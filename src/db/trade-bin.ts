import { and, desc, eq, getTableColumns, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { lockEveryPortfolio } from "@/db/portfolios";
import { portfolios, trades } from "@/db/schema";
import { ownedTrade, ownedTradeOrDeleted } from "@/db/trade-filter";
import { DEFAULT_CURRENCY } from "@/lib/currency";
import { type DeletedTrade, TRADE_BIN_DAYS } from "@/lib/trade-bin";

// Hours, because a day of a server with summer time can have 23 or 25 of them.
const daysAgo = (days: number) =>
	sql`now() - make_interval(hours => ${sql.raw(String(days * 24))})`;
const oldest = daysAgo(TRADE_BIN_DAYS);

/** In the bin. After 30 days the trade is not in the list any more, and waits only for its removal. */
export const isRestorable = sql`${trades.deletedAt} > ${oldest}`;
export const isExpired = sql`${trades.deletedAt} <= ${oldest}`;
/** Older than the limit by a day, so a restore that started before cannot find it. */
export const expiredNow = daysAgo(TRADE_BIN_DAYS + 1);

const isInReview = sql<boolean>`EXISTS (SELECT 1 FROM review_source_trades WHERE trade_id = ${trades.id})`;
const isGroup = sql<boolean>`EXISTS (SELECT 1 FROM trades leg WHERE leg.grouped_into_id = ${trades.id})`;

const GONE = "This trade is not in your journal any more.";

/**
 * Keeps the edit revision, so a restore gives back the same trade: its review and the undo
 * of its import compare that number. A second delete changes nothing.
 */
export async function moveToBin(userId: string, id: number) {
	// A review that saves now holds the same lock, so its link to the trade is visible after the wait.
	const [, moved] = await db.batch([
		lockEveryPortfolio(userId),
		db
			.update(trades)
			.set({ deletedAt: sql`now()` })
			.where(
				and(
					ownedTrade(userId, id),
					isNull(trades.groupedIntoId),
					sql`NOT ${isInReview}`,
					sql`NOT ${isGroup}`,
				),
			)
			.returning({ id: trades.id }),
	]);
	if (moved.length) return;
	const [kept] = await db
		.select({
			deletedAt: trades.deletedAt,
			groupedIntoId: trades.groupedIntoId,
			isInReview,
		})
		.from(trades)
		.where(ownedTradeOrDeleted(userId, id));
	if (!kept) throw new Error(GONE);
	if (kept.deletedAt) return;
	if (kept.isInReview)
		throw new Error(
			"This trade is part of a saved review, so you cannot delete it.",
		);
	if (kept.groupedIntoId !== null)
		throw new Error(
			"This trade is part of a grouped position. Ungroup the position first, then delete it.",
		);
	throw new Error(
		"This trade is a grouped position. Ungroup it first, then delete it.",
	);
}

export async function listDeletedTrades(
	userId: string,
): Promise<DeletedTrade[]> {
	const rows = await db
		.select({
			id: trades.id,
			symbol: trades.symbol,
			side: trades.side,
			entryDate: trades.entryDate,
			netPnl: trades.netPnl,
			portfolioId: portfolios.id,
			accountName: portfolios.name,
			currency: portfolios.currency,
			deletedAt: sql<Date>`${trades.deletedAt}`.mapWith(
				getTableColumns(trades).deletedAt,
			),
		})
		.from(trades)
		.innerJoin(portfolios, eq(portfolios.id, trades.portfolioId))
		.where(and(isRestorable, eq(trades.userId, userId)))
		.orderBy(desc(trades.deletedAt), desc(trades.id));
	return rows.map((row) => ({
		...row,
		currency: row.currency ?? DEFAULT_CURRENCY,
	}));
}

/** A strategy that was deleted in between is taken off the trade. A second restore changes nothing. */
export async function restoreTrade(userId: string, id: number) {
	const hasStrategy = sql`EXISTS (SELECT 1 FROM strategies s WHERE s.id = ${trades.setupId} AND s.user_id = ${userId})`;
	const [, restored] = await db.batch([
		// Also waits for deleteStrategy and for a change of the account currency.
		lockEveryPortfolio(userId),
		db
			.update(trades)
			.set({
				deletedAt: null,
				setupId: sql`CASE WHEN ${hasStrategy} THEN ${trades.setupId} END`,
			})
			.where(and(ownedTradeOrDeleted(userId, id), isRestorable))
			.returning({ id: trades.id }),
	]);
	if (restored.length) return;
	const [live] = await db
		.select({ id: trades.id })
		.from(trades)
		.where(ownedTrade(userId, id));
	if (!live)
		throw new Error("This trade was deleted for good, so it cannot come back.");
}
