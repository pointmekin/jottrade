import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { lockPortfolio, requireOwnedPortfolio } from "@/db/portfolios";
import { insertVersionForNewDay } from "@/db/risk-rules";
import {
	portfolios,
	reviewPeriods,
	riskRuleVersions,
	trades,
} from "@/db/schema";
import { positionRow, tradeScopeDate } from "@/db/trade-filter";
import { zonedDay } from "@/db/trading-day-sql";
import { groupWeekStart } from "@/lib/account-group";
import { followsAccountDay, hasOtherDay } from "@/lib/review";
import type { ReviewPreferencesInput } from "@/lib/review-period";
import { type DayClock, isSameClock, MIDNIGHT } from "@/lib/trading-day";

const preferenceColumns = {
	timezone: portfolios.reviewTimezone,
	weekStartsOn: portfolios.reviewWeekStartsOn,
	dayEndsAt: portfolios.dayEndsAt,
};

const ownedAccount = (userId: string, portfolioId: number) =>
	and(eq(portfolios.id, portfolioId), eq(portfolios.userId, userId));

export async function loadReviewPreferences(
	userId: string,
	portfolioId: number,
) {
	const [row] = await db
		.select(preferenceColumns)
		.from(portfolios)
		.where(ownedAccount(userId, portfolioId));
	if (!row) throw new Error("Account not found.");
	return row;
}

/** The first day of the week of one account, or of several accounts together. */
export async function loadWeekStart(userId: string, portfolioIds: number[]) {
	if (!portfolioIds.length) return groupWeekStart([]);
	return groupWeekStart(
		await db
			.select({ weekStartsOn: portfolios.reviewWeekStartsOn })
			.from(portfolios)
			.where(
				and(
					eq(portfolios.userId, userId),
					inArray(portfolios.id, portfolioIds),
				),
			),
	);
}

/** The preferences and the next version of the rules save together or not at all. */
export async function saveReviewPreferences(
	userId: string,
	data: ReviewPreferencesInput,
) {
	const { portfolioId, timezone, weekStartsOn, dayEndsAt } = data;
	const [, [row], versions] = await db.batch([
		lockPortfolio(userId, portfolioId),
		db
			.update(portfolios)
			.set({
				reviewTimezone: timezone,
				reviewWeekStartsOn: weekStartsOn,
				dayEndsAt,
			})
			.where(ownedAccount(userId, portfolioId))
			.returning(preferenceColumns),
		insertVersionForNewDay(userId, portfolioId),
	]);
	if (!row) throw new Error("Account not found.");
	return { ...row, rulesVersion: versions.rows.at(0)?.version ?? null };
}

/**
 * What a new day of the account would change, before it is saved. `from` and
 * `to` are the days that the screens use, which can be the day of the device.
 */
export async function previewDayChange(
	userId: string,
	{
		portfolioId,
		account,
		from,
		to,
	}: { portfolioId: number; account: DayClock; from: DayClock; to: DayClock },
) {
	await requireOwnedPortfolio(userId, portfolioId);
	const [[counted], reviews, [rules]] = await Promise.all([
		db
			.select({
				total: sql<number>`count(*)`.mapWith(Number),
				moved: isSameClock(from, to)
					? sql<number>`0`.mapWith(Number)
					: sql<number>`count(*) filter (where ${zonedDay(tradeScopeDate, from)} <> ${zonedDay(tradeScopeDate, to)})`.mapWith(
							Number,
						),
			})
			.from(trades)
			.where(
				and(
					positionRow,
					eq(trades.userId, userId),
					eq(trades.portfolioId, portfolioId),
				),
			),
		db
			.select({
				status: reviewPeriods.status,
				resultSnapshot: reviewPeriods.resultSnapshot,
				timezoneSnapshot: reviewPeriods.timezoneSnapshot,
				dayEndsAtSnapshot: reviewPeriods.dayEndsAtSnapshot,
			})
			.from(reviewPeriods)
			.where(
				and(
					eq(reviewPeriods.userId, userId),
					eq(reviewPeriods.portfolioId, portfolioId),
				),
			),
		db
			.select({
				version: riskRuleVersions.version,
				timeZone: riskRuleVersions.timezone,
				dayEndsAt: riskRuleVersions.dayEndsAt,
			})
			.from(riskRuleVersions)
			.where(
				and(
					eq(riskRuleVersions.userId, userId),
					eq(riskRuleVersions.portfolioId, portfolioId),
				),
			)
			.orderBy(desc(riskRuleVersions.version))
			.limit(1),
	]);
	const other = reviews.filter((review) => hasOtherDay(review, account));
	const drafts = other.filter((review) => followsAccountDay(review, account));
	const hasNewRules =
		rules &&
		!isSameClock(rules, account) &&
		(rules.dayEndsAt !== MIDNIGHT || account.dayEndsAt !== MIDNIGHT);
	return {
		trades: counted.total,
		movedTrades: counted.moved,
		drafts: drafts.length,
		finishedReviews: other.length - drafts.length,
		rulesVersion: hasNewRules ? rules.version + 1 : null,
	};
}
