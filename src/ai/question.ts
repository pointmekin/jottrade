import { z } from "zod";
import {
	accountFacts,
	chooseAccount,
	clockOfAccount,
	dayFacts,
	ToolProblem,
} from "@/ai/answer";
import type { AiConnection } from "@/ai/connections";
import {
	type AccountAnalysisScope,
	analysisScopeSchema,
} from "@/lib/analysis-scope";
import { toScopeQuery } from "@/lib/journal-search";
import { DEFAULT_PERIOD, describePeriod, PeriodPreset } from "@/lib/period";
import { TRADE_SIDE_LABEL, TradeSide } from "@/lib/trade";

export const accountShape = {
	account: z
		.number()
		.int()
		.positive()
		.optional()
		.describe(
			"The id of an account from `list_accounts`. Not needed when the connection has one account.",
		),
};

export const periodShape = {
	...accountShape,
	period: z
		.enum(PeriodPreset)
		.exclude(["Custom"])
		.optional()
		.describe("mtd is this month, and ytd is this year."),
	from: z.iso
		.date()
		.optional()
		.describe("The first trading day, for example 2026-03-01."),
	to: z.iso.date().optional().describe("The last trading day."),
};

export const scopeShape = {
	...periodShape,
	symbol: z
		.string()
		.trim()
		.min(1)
		.max(50)
		.optional()
		.describe("Only symbols that contain this text, in the same letter case."),
	side: z.enum(TradeSide).optional(),
};

const scopeQuestion = z.object(scopeShape);
export type ScopeQuestion = z.infer<typeof scopeQuestion>;

function selectionOf({ period, from, to }: ScopeQuestion) {
	if (!from && !to)
		return { preset: period ?? DEFAULT_PERIOD, from: undefined, to: undefined };
	if (period)
		throw new ToolProblem("Give a `period`, or `from` and `to`, not both.");
	if (from && to && from > to)
		throw new ToolProblem("`from` must not be after `to`.");
	return { preset: PeriodPreset.Custom, from, to };
}

/** The account and the period of a question, as the pages ask the server for them. */
export async function resolveQuestion(
	connection: AiConnection,
	question: ScopeQuestion,
) {
	const account = await chooseAccount(connection, question.account);
	const clock = clockOfAccount(account, connection);
	const selection = selectionOf(question);
	const scope: AccountAnalysisScope = {
		...analysisScopeSchema.parse({
			...toScopeQuery(
				{
					period: selection.preset,
					dateFrom: selection.from,
					dateTo: selection.to,
					symbol: question.symbol,
					side: question.side,
				},
				clock,
			),
			portfolioId: account.id,
		}),
		portfolioId: account.id,
	};
	return {
		account,
		clock,
		scope,
		facts: {
			...accountFacts(account),
			period: {
				name: describePeriod(selection, clock),
				from: scope.dateFrom ?? "The first trade",
				to: scope.dateTo ?? "Now",
				...dayFacts(clock),
			},
		},
	};
}

/** The filters of a question in the words of the answer, or "None". */
export function filterFacts({
	symbol,
	side,
	...filters
}: Pick<ScopeQuestion, "symbol" | "side"> & Record<string, unknown>) {
	const given = Object.entries({
		symbolContains: symbol,
		side: side && TRADE_SIDE_LABEL[side],
		...filters,
	}).filter(([, value]) => value !== undefined);
	return given.length > 0 ? Object.fromEntries(given) : "None";
}
