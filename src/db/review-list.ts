import { and, eq, gte, lte, ne, or } from "drizzle-orm";
import { db } from "@/db";
import { toDailyResults } from "@/lib/calendar-days";
import { type ReviewKind, ReviewStatus } from "@/lib/review";
import { reviewRows } from "@/lib/review-list";
import { reviewPeriod } from "@/lib/review-period";
import { tradingDay, tradingDayStart } from "@/lib/trading-day";
import { loadCalendarDays } from "./calendar-days";
import { reviewAccount } from "./reviews";
import { reviewPeriods } from "./schema";

/** The days or weeks of a range with their result, in the review time zone. Both ends are in the range. */
export async function loadReviewList(
	userId: string,
	data: { portfolioId: number; kind: ReviewKind; from?: string; to: string },
) {
	const { portfolioId, kind } = data;
	const account = await reviewAccount(userId, portfolioId);
	const { clock, reviewWeekStartsOn: weekStartsOn } = account;
	const today = tradingDay(new Date(), clock);
	// Whole weeks, so a week shows the same result here and in its review.
	const from =
		data.from && reviewPeriod(data.from, kind, weekStartsOn).periodStart;
	const end = reviewPeriod(data.to, kind, weekStartsOn).periodEndExclusive;
	/** After a change of the day, a draft can be for a day that did not start yet. It must stay in the list. */
	const isEarlyDraft = and(
		eq(reviewPeriods.status, ReviewStatus.Draft),
		or(
			ne(reviewPeriods.timezoneSnapshot, clock.timeZone),
			ne(reviewPeriods.dayEndsAtSnapshot, clock.dayEndsAt),
		),
	);
	const [days, reviews] = await Promise.all([
		loadCalendarDays(userId, [
			{
				portfolioId,
				...clock,
				range: {
					from: from ? tradingDayStart(from, clock) : new Date(0),
					to: tradingDayStart(end, clock),
				},
			},
		]),
		db
			.select({
				start: reviewPeriods.periodStart,
				endExclusive: reviewPeriods.periodEndExclusive,
				status: reviewPeriods.status,
				results: reviewPeriods.resultSnapshot,
				timezoneSnapshot: reviewPeriods.timezoneSnapshot,
				dayEndsAtSnapshot: reviewPeriods.dayEndsAtSnapshot,
			})
			.from(reviewPeriods)
			.where(
				and(
					eq(reviewPeriods.userId, userId),
					eq(reviewPeriods.portfolioId, portfolioId),
					eq(reviewPeriods.kind, kind),
					from ? gte(reviewPeriods.periodStart, from) : undefined,
					or(
						lte(reviewPeriods.periodStart, data.to),
						data.to >= today ? isEarlyDraft : undefined,
					),
				),
			),
	]);
	return reviewRows({
		days: toDailyResults(days),
		reviews,
		kind,
		weekStartsOn,
		clock,
		today,
	});
}
