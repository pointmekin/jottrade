import { and, eq, inArray, type SQL, sql } from "drizzle-orm";
import { db } from "@/db";
import { currentExecutionFingerprint } from "@/lib/review-execution-fingerprint";
import { TradeStatus } from "@/lib/trade";
import { trades } from "./schema";
import { ownedTrade } from "./trade-filter";

export async function loadTradeAnnotation(
	userId: string,
	portfolioId: number,
	id: number,
) {
	const [trade] = await db
		.select()
		.from(trades)
		.where(and(ownedTrade(userId, id), eq(trades.portfolioId, portfolioId)));
	if (!trade) throw new Error("Trade not found.");
	const executionFingerprint = await currentExecutionFingerprint(trade);
	return {
		trade,
		executionFingerprint,
		reviewed:
			trade.reviewedExecutionFingerprint === executionFingerprint &&
			trade.reviewedAt !== null,
	};
}
export async function writeTradeAnnotation(
	userId: string,
	data: {
		portfolioId: number;
		id: number;
		expectedRevision: number;
		notes: string;
		review: "KEEP" | "COMPLETE" | "REOPEN";
		expectedFingerprint?: string;
	},
) {
	const { trade, executionFingerprint } = await loadTradeAnnotation(
		userId,
		data.portfolioId,
		data.id,
	);
	if (
		data.review === "COMPLETE" &&
		data.expectedFingerprint !== executionFingerprint
	)
		throw new Error("This trade changed. Reload before marking reviewed.");
	let reviewedAt = trade.reviewedAt;
	let reviewedExecutionFingerprint = trade.reviewedExecutionFingerprint;
	let reviewedEditRevision: SQL | null | undefined;
	if (data.review === "COMPLETE") {
		reviewedAt = new Date();
		reviewedExecutionFingerprint = executionFingerprint;
		reviewedEditRevision = sql`${trades.editRevision} + 1`;
	}
	if (data.review === "REOPEN") {
		reviewedAt = null;
		reviewedExecutionFingerprint = null;
		reviewedEditRevision = null;
	}
	const rows = await db.batch([
		db.execute(
			sql`select id from portfolios where id = ${data.portfolioId} and user_id = ${userId} for update`,
		),
		db
			.update(trades)
			.set({
				notes: data.notes,
				reviewedAt,
				reviewedExecutionFingerprint,
				reviewedEditRevision,
				annotationRevision: sql`${trades.annotationRevision} + 1`,
				editRevision: sql`${trades.editRevision} + 1`,
			})
			.where(
				and(
					ownedTrade(userId, data.id),
					eq(trades.portfolioId, data.portfolioId),
					eq(trades.annotationRevision, data.expectedRevision),
					data.review === "COMPLETE"
						? eq(trades.editRevision, trade.editRevision)
						: undefined,
				),
			)
			.returning({ revision: trades.annotationRevision, notes: trades.notes }),
	]);
	const [saved] = rows[1];
	if (!saved)
		throw new Error(
			"This trade changed elsewhere. Your draft is kept. Reload to resolve.",
		);
	return { revision: saved.revision, fields: { notes: saved.notes ?? "" } };
}

/**
 * Compares the mistake itself, not the revision of the trade: a note that is
 * saved at the same moment must not stop it. The same mistake twice is a retry.
 */
export async function writeTradeMistake(
	userId: string,
	data: { id: number; expected: string[]; mistake: string },
) {
	const saved = await db
		.update(trades)
		.set({
			mistake: data.mistake,
			editRevision: sql`${trades.editRevision} + 1`,
		})
		.where(
			and(
				ownedTrade(userId, data.id),
				inArray(sql`coalesce(${trades.mistake}, '')`, [
					...data.expected,
					data.mistake,
				]),
			),
		)
		.returning({ id: trades.id });
	if (!saved.length)
		throw new Error("Another tab or device changed it. Choose again.");
}

/** The last choice wins: one number replaces another, so no other choice is lost. */
export async function writeExecutionRating(
	userId: string,
	data: { id: number; rating: number | null },
) {
	const saved = await db
		.update(trades)
		.set({
			executionRating: data.rating,
			isRatedAfterExit:
				data.rating === null
					? null
					: sql`${trades.status} is not distinct from ${TradeStatus.Closed}`,
			editRevision: sql`${trades.editRevision} + 1`,
		})
		.where(ownedTrade(userId, data.id))
		.returning({ isRatedAfterExit: trades.isRatedAfterExit });
	if (!saved.length) throw new Error("This trade is not there any more.");
	return saved[0];
}
