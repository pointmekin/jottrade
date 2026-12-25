import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { resolveAccounts } from "@/db/account-scope";
import {
	filteredTradeIds,
	hasAnyTrade,
	hasWeekendTrade,
	loadCalendarDays,
} from "@/db/calendar-days";
import { loadComplianceHistory } from "@/db/risk-rule-compliance";
import {
	type AccountAnalysisScope,
	analysisScopeSchema,
	isTradeAttributeFiltered,
	periodBoundSchema,
} from "@/lib/analysis-scope";
import {
	mergeBreaks,
	ruleBreaksByDay,
	toDailyResults,
} from "@/lib/calendar-days";
import { evaluateCompliance } from "@/lib/risk-rule-compliance";
import { boundStart, clockOf } from "@/lib/trading-day";
import { authMiddleware } from "./auth-middleware";

const calendarSchema = analysisScopeSchema.extend({
	year: z.number(),
	month: z.number(),
	from: periodBoundSchema,
	to: periodBoundSchema,
});

/** Without `from`, the days start at the first trade. The end is not in the range. */
const dailyResultsSchema = analysisScopeSchema
	.omit({ dateFrom: true, dateTo: true })
	.extend({ from: periodBoundSchema.optional(), to: periodBoundSchema });

/** The instants of the same days in one account. The end is not in the range. */
const rangeOf = (
	account: AccountAnalysisScope,
	{ from, to }: { from?: string; to: string },
) => ({
	from: new Date(from ? boundStart(from, account) : 0),
	to: new Date(boundStart(to, account)),
});

/** The month inside the period. The period end is inclusive; the month end is not. */
function monthInPeriod(
	account: AccountAnalysisScope,
	month: { from: string; to: string },
) {
	const { dateFrom, dateTo } = account;
	const { from, to } = rangeOf(account, month);
	const periodFrom = dateFrom ? Date.parse(dateFrom) : -Infinity;
	const periodTo = dateTo ? Date.parse(dateTo) + 1 : Infinity;
	return {
		from: new Date(Math.max(from.getTime(), periodFrom)),
		to: new Date(Math.min(to.getTime(), periodTo)),
	};
}

export const getCalendarData = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(calendarSchema)
	.handler(async ({ data, context }) => {
		const { userId } = context;
		const accounts = (await resolveAccounts(userId, data))
			.map((account) => ({ ...account, range: monthInPeriod(account, data) }))
			.filter(({ range }) => range.from < range.to);
		return loadCalendarDays(userId, accounts, { withNotes: true });
	});

/** The broken rules of each day, as Reviews and Home count them. A filter keeps the breaks of its own trades. */
export const getCalendarRuleBreaks = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(calendarSchema)
	.handler(async ({ data, context }) => {
		const { userId } = context;
		const accounts = await resolveAccounts(userId, data);
		const [histories, shownIds] = await Promise.all([
			Promise.all(
				accounts.map(({ portfolioId }) =>
					loadComplianceHistory(userId, portfolioId),
				),
			),
			isTradeAttributeFiltered(data)
				? filteredTradeIds(userId, accounts)
				: null,
		]);
		return mergeBreaks(
			accounts.map((account, index) => {
				const history = histories[index];
				if (!history) return {};
				const { from, to } = rangeOf(account, data);
				const { violations } = evaluateCompliance(history, {
					from,
					to: new Date(to.getTime() - 1),
				});
				const shown = shownIds
					? violations.filter((violation) =>
							violation.sourceTradeIds.some((id) => shownIds.has(id)),
						)
					: violations;
				return ruleBreaksByDay(shown, account, account.portfolioId);
			}),
		);
	});

export const getHasWeekendTrades = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(
		analysisScopeSchema.pick({
			portfolioId: true,
			timeZone: true,
			dayEndsAt: true,
		}),
	)
	.handler(async ({ data, context }) => {
		const { userId } = context;
		const accounts = await resolveAccounts(userId, data);
		const answers = await Promise.all(
			accounts.map((account) =>
				hasWeekendTrade(userId, account.portfolioId, clockOf(account)),
			),
		);
		return answers.includes(true);
	});

/** The bars of the period strip: trades and result per day, in one read. */
export const getDailyResults = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(dailyResultsSchema)
	.handler(async ({ data, context }) => {
		const { userId } = context;
		const accounts = await resolveAccounts(userId, data);
		const days = toDailyResults(
			await loadCalendarDays(
				userId,
				accounts.map((account) => ({
					...account,
					range: rangeOf(account, data),
				})),
			),
		);
		const hasTrades =
			Object.keys(days).length > 0 ||
			(await hasAnyTrade(
				userId,
				accounts.map(({ portfolioId }) => portfolioId),
			));
		return { days, hasTrades };
	});
