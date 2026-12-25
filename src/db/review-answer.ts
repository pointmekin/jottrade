import { eq } from "drizzle-orm";
import { db } from "@/db";
import { ReviewKind, ReviewStatus } from "@/lib/review";
import { reviewPeriod } from "@/lib/review-period";
import { tradingDay } from "@/lib/trading-day";
import { promiseOf } from "./review-promise";
import { findReview, reviewAccount } from "./reviews";
import { reviewPeriods } from "./schema";

/**
 * Saves "Kept it" (true), "Did not" (false) or no answer (null) in the review
 * that looks back on the promise. Without `review`, that is the daily review of
 * today. A missing review becomes an empty draft at revision 0, and an answer
 * never changes the revision, so text that waits to be saved gets no conflict.
 */
export async function answerPromise(
	userId: string,
	data: {
		portfolioId: number;
		review?: { kind: ReviewKind; start: string };
		promiseReviewId: number;
		kept: boolean | null;
	},
) {
	const { portfolioId, kept } = data;
	const account = await reviewAccount(userId, portfolioId);
	const { kind, start } = data.review ?? {
		kind: ReviewKind.Daily,
		start: tradingDay(new Date(), account.clock),
	};
	const existing = await findReview(userId, { portfolioId, kind, start });
	const window =
		existing ?? reviewPeriod(start, kind, account.reviewWeekStartsOn);
	if (window.periodStart !== start)
		throw new Error("Select the start of this review week.");
	const promise = await promiseOf(
		userId,
		{ portfolioId, kind },
		start,
		existing,
	);
	if (!promise?.text || promise.reviewId !== data.promiseReviewId)
		throw new Error("The last promise changed. Reload, then answer again.");
	const answer = {
		commitmentKept: kept,
		previousReviewId: promise.reviewId,
		previousCommitmentSnapshot: promise.text,
	};
	const [saved] = await db
		.insert(reviewPeriods)
		.values({
			userId,
			portfolioId,
			kind,
			periodStart: window.periodStart,
			periodEndExclusive: window.periodEndExclusive,
			timezoneSnapshot: account.clock.timeZone,
			dayEndsAtSnapshot: account.clock.dayEndsAt,
			weekStartsOnSnapshot: account.reviewWeekStartsOn,
			currencySnapshot: account.currency ?? "USD",
			...answer,
		})
		.onConflictDoUpdate({
			target: [
				reviewPeriods.portfolioId,
				reviewPeriods.kind,
				reviewPeriods.periodStart,
			],
			set: { ...answer, updatedAt: new Date() },
			setWhere: eq(reviewPeriods.status, ReviewStatus.Draft),
		})
		.returning({ kept: reviewPeriods.commitmentKept });
	if (!saved)
		throw new Error("This review is finished. Reopen it to change the answer.");
	return { kind, start, kept: saved.kept };
}
