import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { loadPeriodNotes } from "@/db/account-history";
import { resolveAccounts } from "@/db/account-scope";
import { loadClosedAccounts } from "@/db/closed-scope";
import { loadOpenPositions } from "@/db/open-positions";
import { requireOwnedPortfolio } from "@/db/portfolios";
import { readOpenPrices } from "@/db/position-prices";
import { loadReviewFocus } from "@/db/review-focus";
import { loadRuleHistory } from "@/db/risk-rule-compliance";
import { accountGroupSchema, accountScopeSchema } from "@/lib/account-scope";
import { analysisScopeSchema } from "@/lib/analysis-scope";
import { evaluateHomeToday } from "@/lib/home-today";
import {
	latestTrades,
	summarizeInsight,
	toListedTrade,
} from "@/lib/insight-groups";
import { journalDays } from "@/lib/result-line";
import { accountClock } from "@/lib/trading-day";
import { authMiddleware } from "./auth-middleware";

const LATEST_SIZE = 5;

const accountSchema = z.object({ portfolioId: z.number().int().positive() });

async function readToday(
	userId: string,
	portfolioId: number,
	timeZone: string,
) {
	const [account, history, prices] = await Promise.all([
		requireOwnedPortfolio(userId, portfolioId),
		loadRuleHistory(userId, portfolioId),
		readOpenPrices(userId, portfolioId),
	]);
	return evaluateHomeToday(history, [...prices.values()], {
		clock: accountClock({
			timezone: account.reviewTimezone ?? timeZone,
			dayEndsAt: account.dayEndsAt,
		}),
		now: new Date(),
		limits: account,
	});
}

/** Live, for the whole account. `timeZone` decides the day of an account without rules and without a review timezone. */
export const getHomeToday = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(
		accountSchema.extend(analysisScopeSchema.pick({ timeZone: true }).shape),
	)
	.handler(({ data, context }) =>
		readToday(context.userId, data.portfolioId, data.timeZone),
	);

/** Today of each account of a group. Each has its own day and its own limits, so the page adds only the results. */
export const getHomeTodays = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(
		z
			.object({ portfolioId: accountGroupSchema })
			.extend(analysisScopeSchema.pick({ timeZone: true }).shape),
	)
	.handler(async ({ data, context }) => {
		const { userId } = context;
		const accounts = await resolveAccounts(userId, data);
		return Promise.all(
			accounts.map(async ({ portfolioId }) => ({
				portfolioId,
				today: await readToday(userId, portfolioId, data.timeZone),
			})),
		);
	});

export const getOpenPositions = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(z.object({ portfolioId: accountScopeSchema }))
	.handler(async ({ data, context }) => {
		const { userId } = context;
		const accounts = await resolveAccounts(userId, data);
		const positions = await Promise.all(
			accounts.map(({ portfolioId }) => loadOpenPositions(userId, portfolioId)),
		);
		if (positions.length === 1) return positions[0];
		// The order of the "Open" group in Trades.
		return positions
			.flat()
			.sort(
				(a, b) =>
					Date.parse(b.entryDate) - Date.parse(a.entryDate) || b.id - a.id,
			);
	});

export const getReviewFocus = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(accountSchema)
	.handler(({ data, context }) =>
		loadReviewFocus(context.userId, data.portfolioId),
	);

/** What Home shows about the closed trades of the scope next to the totals of `getAnalytics`. */
export const getHomeTrades = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(analysisScopeSchema)
	.handler(async ({ data, context }) => {
		const { userId } = context;
		const resolved = await resolveAccounts(userId, data);
		const [scope, notes] = await Promise.all([
			loadClosedAccounts(userId, data.portfolioId, resolved),
			loadPeriodNotes(userId, resolved),
		]);
		const closed = scope.closed.map((trade) => ({
			...trade,
			notes: notes.get(trade.id) ?? null,
		}));
		const { count, avgPnl, avgR } = summarizeInsight("all", "All", closed);
		return {
			count,
			avgPnl,
			avgR,
			withR: closed.filter((trade) => trade.r !== null).length,
			days: journalDays(closed),
			latest: latestTrades(closed, LATEST_SIZE).map(toListedTrade),
		};
	});

export type { OpenPosition } from "@/db/open-positions";
export type { ReviewFocus } from "@/db/review-focus";
export type HomeTrades = Awaited<ReturnType<typeof getHomeTrades>>;
