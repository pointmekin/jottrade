import { and, eq, gte, lte } from "drizzle-orm";
import { db } from "@/db";
import { toDailyResults } from "@/lib/calendar-days";
import { toDayKey, zonedDayStart } from "@/lib/date";
import type { ReviewKind } from "@/lib/review";
import { reviewRows } from "@/lib/review-list";
import { reviewPeriod } from "@/lib/review-period";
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
	const { reviewTimezone: timeZone, reviewWeekStartsOn: weekStartsOn } =
		account;
	// Whole weeks, so a week shows the same result here and in its review.
	const from =
		data.from && reviewPeriod(data.from, kind, weekStartsOn).periodStart;
	const end = reviewPeriod(data.to, kind, weekStartsOn).periodEndExclusive;
	const [days, reviews] = await Promise.all([
		loadCalendarDays(
			userId,
			{ portfolioId, timeZone },
			{
				from: from ? zonedDayStart(from, timeZone) : new Date(0),
				to: zonedDayStart(end, timeZone),
			},
		),
		db
			.select({
				start: reviewPeriods.periodStart,
				endExclusive: reviewPeriods.periodEndExclusive,
				status: reviewPeriods.status,
				results: reviewPeriods.resultSnapshot,
			})
			.from(reviewPeriods)
			.where(
				and(
					eq(reviewPeriods.userId, userId),
					eq(reviewPeriods.portfolioId, portfolioId),
					eq(reviewPeriods.kind, kind),
					from ? gte(reviewPeriods.periodStart, from) : undefined,
					lte(reviewPeriods.periodStart, data.to),
				),
			),
	]);
	return reviewRows({
		days: toDailyResults(days),
		reviews,
		kind,
		weekStartsOn,
		today: toDayKey(new Date(), timeZone),
	});
}
