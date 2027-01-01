import { and, desc, eq, lte } from "drizzle-orm";
import { db } from "@/db";
import type { PromiseRow } from "@/lib/promise-history";
import { ReviewKind, type ReviewPromise, ReviewStatus } from "@/lib/review";
import { reviewPeriods } from "./schema";

type StoredReview = typeof reviewPeriods.$inferSelect;
type PromiseScope = { portfolioId: number; kind: ReviewKind };

const PROMISE_COLUMNS = {
	reviewId: reviewPeriods.id,
	text: reviewPeriods.nextAction,
	kind: reviewPeriods.kind,
	periodStart: reviewPeriods.periodStart,
	periodEndExclusive: reviewPeriods.periodEndExclusive,
};

/**
 * What the trader wrote in the last completed review that ended before the
 * period. A day looks at days and weeks; a week looks at weeks only. When a day
 * and a week end together, the week wins, because it was written about both.
 */
export async function lastPromise(
	userId: string,
	{ portfolioId, kind }: PromiseScope,
	periodStart: string,
): Promise<ReviewPromise | null> {
	const [last] = await db
		.select(PROMISE_COLUMNS)
		.from(reviewPeriods)
		.where(
			and(
				eq(reviewPeriods.userId, userId),
				eq(reviewPeriods.portfolioId, portfolioId),
				kind === ReviewKind.Weekly
					? eq(reviewPeriods.kind, ReviewKind.Weekly)
					: undefined,
				eq(reviewPeriods.status, ReviewStatus.Complete),
				lte(reviewPeriods.periodEndExclusive, periodStart),
			),
		)
		.orderBy(desc(reviewPeriods.periodEndExclusive), desc(reviewPeriods.kind))
		.limit(1);
	return last ?? null;
}

/** The promises and the answers of an account. Each review can hold both. */
export const loadPromiseRows = (
	userId: string,
	portfolioId: number,
): Promise<PromiseRow[]> =>
	db
		.select({
			id: reviewPeriods.id,
			kind: reviewPeriods.kind,
			status: reviewPeriods.status,
			periodStart: reviewPeriods.periodStart,
			periodEndExclusive: reviewPeriods.periodEndExclusive,
			nextAction: reviewPeriods.nextAction,
			previousReviewId: reviewPeriods.previousReviewId,
			previousCommitmentSnapshot: reviewPeriods.previousCommitmentSnapshot,
			commitmentKept: reviewPeriods.commitmentKept,
		})
		.from(reviewPeriods)
		.where(
			and(
				eq(reviewPeriods.userId, userId),
				eq(reviewPeriods.portfolioId, portfolioId),
			),
		);

async function storedPromise(
	userId: string,
	review: StoredReview,
): Promise<ReviewPromise | null> {
	const { previousReviewId, previousCommitmentSnapshot } = review;
	if (previousReviewId === null) return null;
	const [source] = await db
		.select(PROMISE_COLUMNS)
		.from(reviewPeriods)
		.where(
			and(
				eq(reviewPeriods.id, previousReviewId),
				eq(reviewPeriods.userId, userId),
			),
		);
	return {
		reviewId: previousReviewId,
		kind: source?.kind ?? null,
		periodStart: source?.periodStart ?? null,
		periodEndExclusive: source?.periodEndExclusive ?? null,
		text: previousCommitmentSnapshot ?? "",
	};
}

/** The review answered its promise, or was completed with it, so a later review must not replace it. */
const holdsPromise = (review: StoredReview) =>
	review.status === ReviewStatus.Complete ||
	review.resultSnapshot !== null ||
	review.commitmentKept !== null ||
	review.commitmentReflection !== "";

/** The promise that a review looks back on. */
export async function promiseOf(
	userId: string,
	scope: PromiseScope,
	periodStart: string,
	existing: StoredReview | undefined,
) {
	const stored = existing ? await storedPromise(userId, existing) : null;
	if (existing && holdsPromise(existing)) return stored;
	const last = await lastPromise(userId, scope, periodStart);
	return stored?.text && !last?.text ? stored : last;
}
