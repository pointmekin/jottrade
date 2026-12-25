import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { loadClosedScope } from "@/db/closed-scope";
import { loadOpenPositions } from "@/db/open-positions";
import { requireOwnedPortfolio } from "@/db/portfolios";
import { readOpenPrices } from "@/db/position-prices";
import { loadReviewFocus } from "@/db/review-focus";
import { loadRuleHistory } from "@/db/risk-rule-compliance";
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

/** Live, for the whole account. `timeZone` decides the day of an account without rules and without a review timezone. */
export const getHomeToday = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(
		accountSchema.extend(analysisScopeSchema.pick({ timeZone: true }).shape),
	)
	.handler(async ({ data, context }) => {
		const { userId } = context;
		const [account, history, prices] = await Promise.all([
			requireOwnedPortfolio(userId, data.portfolioId),
			loadRuleHistory(userId, data.portfolioId),
			readOpenPrices(userId, data.portfolioId),
		]);
		return evaluateHomeToday(history, [...prices.values()], {
			clock: accountClock({
				timezone: account.reviewTimezone ?? data.timeZone,
				dayEndsAt: account.dayEndsAt,
			}),
			now: new Date(),
			limits: account,
		});
	});

export const getOpenPositions = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(accountSchema)
	.handler(({ data, context }) =>
		loadOpenPositions(context.userId, data.portfolioId),
	);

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
		const { closed } = await loadClosedScope(context.userId, data);
		const { count, avgPnl, avgR } = summarizeInsight("all", "All", closed);
		return {
			count,
			avgPnl,
			avgR,
			withR: closed.filter((trade) => trade.r !== null).length,
			days: journalDays(closed, data),
			latest: latestTrades(closed, LATEST_SIZE).map(toListedTrade),
		};
	});

export type { OpenPosition } from "@/db/open-positions";
export type { ReviewFocus } from "@/db/review-focus";
export type HomeTrades = Awaited<ReturnType<typeof getHomeTrades>>;
