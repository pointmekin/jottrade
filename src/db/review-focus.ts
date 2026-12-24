import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { toDayKey } from "@/lib/date";
import { ReviewKind, ReviewStatus } from "@/lib/review";
import { promiseOf } from "./review-promise";
import { findReview } from "./reviews";
import { portfolios } from "./schema";

/**
 * The promise that the daily review of today looks back on, with its answer.
 * It is the review that `answerPromise` writes to without `review`, so Home and
 * Reviews show the same answer. Null when there is no promise.
 */
export async function loadReviewFocus(userId: string, portfolioId: number) {
	const [account] = await db
		.select({ timezone: portfolios.reviewTimezone })
		.from(portfolios)
		.where(and(eq(portfolios.id, portfolioId), eq(portfolios.userId, userId)));
	if (!account) throw new Error("Account not found.");
	// The timezone is set before the first review, so without one there is no promise.
	if (!account.timezone) return null;
	const start = toDayKey(new Date(), account.timezone);
	const scope = { portfolioId, kind: ReviewKind.Daily, start };
	const existing = await findReview(userId, scope);
	const promise = await promiseOf(userId, scope, start, existing);
	if (!promise?.text) return null;
	return {
		reviewId: promise.reviewId,
		text: promise.text,
		kept: existing?.commitmentKept ?? null,
		isComplete: existing?.status === ReviewStatus.Complete,
	};
}

export type ReviewFocus = NonNullable<
	Awaited<ReturnType<typeof loadReviewFocus>>
>;
