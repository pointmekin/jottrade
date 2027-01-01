import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { withRealizations } from "@/db/positions";
import { cashFlows, trades } from "@/db/schema";
import {
	inAnyAccount,
	liveTrade,
	positionRow,
	tradeAdherence,
	tradeConditions,
	tradeRuleCheck,
} from "@/db/trade-filter";
import { tradeOutcome } from "@/db/trade-outcome-sql";
import {
	type AccountFilter,
	isTradeAttributeFiltered,
} from "@/lib/analysis-scope";
import { groupBy } from "@/lib/group-by";
import type { TradeOutcome } from "@/lib/trade-outcome";

// Each page load reads every trade of the account. A whole row is about 2 KB,
// and the Neon HTTP driver refuses a response above 64 MB.
const historyColumns = {
	id: trades.id,
	portfolioId: trades.portfolioId,
	executionCount: trades.executionCount,
	symbol: trades.symbol,
	side: trades.side,
	status: trades.status,
	entryDate: trades.entryDate,
	exitDate: trades.exitDate,
	netPnl: trades.netPnl,
	outcome: tradeOutcome,
	initialRiskAmount: trades.initialRiskAmount,
	riskCurrency: sql<
		string | null
	>`${trades.initialRiskSnapshot}->>'accountCurrency'`,
	setupId: trades.setupId,
	mistake: trades.mistake,
};

type HistoryRow = Pick<
	typeof trades.$inferSelect,
	Exclude<keyof typeof historyColumns, "riskCurrency" | "outcome">
> & { riskCurrency: string | null; outcome: TradeOutcome };

const toTradeRecord = ({ riskCurrency, ...trade }: HistoryRow) => ({
	...trade,
	netPnl: Number(trade.netPnl ?? 0),
	hasResult: trade.netPnl !== null,
	initialRiskSnapshot: riskCurrency ? { accountCurrency: riskCurrency } : null,
});

/** Every trade and cash flow of some accounts, by account. An account of another user has none. */
export async function loadAccountHistories(
	userId: string,
	portfolioIds: number[],
) {
	const [tradeRows, flowRows] = portfolioIds.length
		? await Promise.all([
				db
					.select(historyColumns)
					.from(trades)
					.where(
						and(
							positionRow,
							eq(trades.userId, userId),
							inArray(trades.portfolioId, portfolioIds),
						),
					)
					// PostgreSQL can move a row after an update, so equal groups would change places.
					.orderBy(trades.id),
				db
					.select({
						portfolioId: cashFlows.portfolioId,
						occurredAt: cashFlows.occurredAt,
						amount: cashFlows.amount,
						kind: cashFlows.kind,
					})
					.from(cashFlows)
					.where(
						and(
							eq(cashFlows.userId, userId),
							inArray(cashFlows.portfolioId, portfolioIds),
						),
					),
			])
		: [[], []];
	const byAccount = groupBy(
		await withRealizations(userId, tradeRows.map(toTradeRecord)),
		(trade) => trade.portfolioId,
	);
	const flowsByAccount = groupBy(flowRows, (flow) => flow.portfolioId);
	return new Map(
		portfolioIds.map((id) => [
			id,
			{
				trades: byAccount.get(id) ?? [],
				cashFlows: (flowsByAccount.get(id) ?? []).map(
					({ occurredAt, amount, kind }) => ({
						occurredAt,
						amount: Number(amount),
						kind,
					}),
				),
			},
		]),
	);
}

export async function loadAccountHistory(userId: string, portfolioId: number) {
	const histories = await loadAccountHistories(userId, [portfolioId]);
	return histories.get(portfolioId) ?? { trades: [], cashFlows: [] };
}

export type AccountHistory = Awaited<ReturnType<typeof loadAccountHistory>>;

/**
 * The trades that match the trade attributes, or `undefined` without a trade
 * attribute filter. The caller applies the period, so open positions carried
 * into it still count.
 */
export async function loadMatchingTrades(
	userId: string,
	accounts: AccountFilter[],
) {
	const [filter] = accounts;
	if (!filter || !isTradeAttributeFiltered(filter)) return undefined;
	const rows = await db
		.select(historyColumns)
		.from(trades)
		.where(
			inAnyAccount(accounts, (account) =>
				tradeConditions(userId, {
					...account,
					dateFrom: undefined,
					dateTo: undefined,
				}),
			),
		)
		.orderBy(trades.id);
	return withRealizations(userId, rows.map(toTradeRecord));
}

/** Each account with its own history, and the part of it that matches the filters. */
export async function loadAccounts<T extends AccountFilter>(
	userId: string,
	accounts: T[],
) {
	const [histories, matching] = await Promise.all([
		loadAccountHistories(
			userId,
			accounts.map(({ portfolioId }) => portfolioId),
		),
		loadMatchingTrades(userId, accounts),
	]);
	const matchingOf =
		matching && groupBy(matching, (trade) => trade.portfolioId);
	return accounts.map((scope) => ({
		scope,
		history: histories.get(scope.portfolioId) ?? { trades: [], cashFlows: [] },
		matching: matchingOf && (matchingOf.get(scope.portfolioId) ?? []),
	}));
}

const byId = (rows: { id: number; notes: string | null }[]) =>
	new Map(rows.map(({ id, notes }) => [id, notes]));

// PostgreSQL keeps microseconds and a `Date` does not. So in SQL, a close in the
// last millisecond of the period can be after `dateTo`.
const afterLastMillisecond = (dateTo: string) =>
	new Date(Date.parse(dateTo) + 1).toISOString();

/**
 * The notes of the accounts in the period, by trade. It ignores the other
 * filters, so the caller looks up its own trades.
 */
export async function loadPeriodNotes(
	userId: string,
	accounts: AccountFilter[],
) {
	return byId(
		await db
			.select({ id: trades.id, notes: trades.notes })
			.from(trades)
			.where(
				and(
					isNotNull(trades.notes),
					inAnyAccount(accounts, ({ portfolioId, dateFrom, dateTo }) =>
						tradeConditions(userId, {
							portfolioId,
							dateFrom,
							dateTo: dateTo && afterLastMillisecond(dateTo),
						}),
					),
				),
			),
	);
}

/** The history has no notes. Use this for the few trades that a page lists. */
export async function withNotes<T extends { id: number }>(
	userId: string,
	listed: T[],
): Promise<(T & { notes: string | null })[]> {
	if (listed.length === 0) return [];
	const ids = listed.map(({ id }) => id);
	const notesOf = byId(
		await db
			.select({ id: trades.id, notes: trades.notes })
			.from(trades)
			.where(
				and(liveTrade, eq(trades.userId, userId), inArray(trades.id, ids)),
			),
	);
	return listed.map((trade) => ({
		...trade,
		notes: notesOf.get(trade.id) ?? null,
	}));
}

export async function loadTradeChecks(
	userId: string,
	accounts: { portfolioId: number }[],
) {
	const rows = accounts.length
		? await db
				.select({
					id: trades.id,
					adherence: tradeAdherence,
					ruleCheck: tradeRuleCheck,
				})
				.from(trades)
				.where(
					and(
						positionRow,
						eq(trades.userId, userId),
						inArray(
							trades.portfolioId,
							accounts.map(({ portfolioId }) => portfolioId),
						),
					),
				)
		: [];
	return {
		adherence: new Map(rows.map((row) => [row.id, row.adherence])),
		ruleCheck: new Map(rows.map((row) => [row.id, row.ruleCheck])),
	};
}
