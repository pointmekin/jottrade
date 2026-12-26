import { and, asc, eq, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { REVIEW_QUEUE_PAGE_SIZE } from "@/lib/review";
import { TradeStatus } from "@/lib/trade";
import { executionFingerprintSql } from "./review-fingerprint-sql";
import { trades } from "./schema";
import { positionRow } from "./trade-filter";

export type ReviewQueueScope = {
	userId: string;
	portfolioId: number;
	openTrades: boolean;
};

/**
 * Never reviewed, or the execution changed after the review. The fingerprint is
 * slow, so the database computes it only for a trade that was written after its
 * review: a new note or tag also raises `editRevision`. A review from before
 * `reviewedEditRevision` has no value there, so it needs the fingerprint too.
 */
export const waitsForReview = sql<boolean>`${or(
	isNull(trades.reviewedAt),
	sql`case when ${trades.reviewedEditRevision} = ${trades.editRevision} then false else ${trades.reviewedExecutionFingerprint} is distinct from ${executionFingerprintSql} end`,
)}`;

export const inReviewQueue = ({
	userId,
	portfolioId,
	openTrades,
}: ReviewQueueScope) =>
	and(
		eq(trades.userId, userId),
		eq(trades.portfolioId, portfolioId),
		openTrades
			? sql`${trades.status} is distinct from ${TradeStatus.Closed}`
			: eq(trades.status, TradeStatus.Closed),
		waitsForReview,
	);

export const countReviewQueue = (scope: ReviewQueueScope) =>
	db.$count(trades, and(positionRow, inReviewQueue(scope)));

/** When a closed trade got its result. */
export const realizedAtSql =
	sql<Date>`coalesce(${trades.exitDate}, ${trades.entryDate})`.mapWith(
		trades.entryDate,
	);

export async function readReviewQueue(scope: ReviewQueueScope, page: number) {
	const rows = await db
		.select({
			id: trades.id,
			symbol: trades.symbol,
			side: trades.side,
			netPnl: trades.netPnl,
			realizedAt: realizedAtSql,
			reviewedAt: trades.reviewedAt,
			total: sql<number>`count(*) over ()`.mapWith(Number),
		})
		.from(trades)
		.where(and(positionRow, inReviewQueue(scope)))
		.orderBy(asc(realizedAtSql), asc(trades.id))
		.limit(REVIEW_QUEUE_PAGE_SIZE)
		.offset((page - 1) * REVIEW_QUEUE_PAGE_SIZE);
	// A page after the last one has no row that can carry the total.
	const total =
		rows[0]?.total ?? (page > 1 ? await countReviewQueue(scope) : 0);
	return { total, trades: rows.map(({ total: _total, ...trade }) => trade) };
}
