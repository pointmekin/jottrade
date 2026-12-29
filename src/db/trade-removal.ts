import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { trades } from "@/db/schema";
import { expiredNow, isExpired, isRestorable } from "@/db/trade-bin";
import { ownedTradeOrDeleted } from "@/db/trade-filter";
import { deleteGcpPrefix, hasStorage, tradeObjectPrefix } from "@/lib/gcp";
import { BROKER_SYNC_SOURCES, removedTicketKey } from "@/lib/import-record";
import { TradeStatus } from "@/lib/trade";

/** The cron job has 300 seconds in all. The rest waits for the next day. */
const TIME_BUDGET_MS = 120_000;
const PARALLEL = 5;

const SYNC_SOURCES = JSON.stringify(Object.values(BROKER_SYNC_SOURCES));

/**
 * A position that was open when the trader deleted it can still change at the broker. This
 * keeps its ticket, so a later sync does not bring it back as a new trade.
 */
const keepRemovedTicket = (id: number) =>
	db.execute(
		sql`INSERT INTO import_identities (user_id, portfolio_id, kind, fingerprint, occurrence, recorded_record_id, state, batch_id)
 SELECT t.user_id, t.portfolio_id, 'trades', ${removedTicketKey("")} || t.broker_ticket, 0, t.id, 'undone', i.batch_id
 FROM trades t JOIN import_identities i ON i.trade_id = t.id
 WHERE t.id = ${id} AND t.deleted_at IS NOT NULL AND t.status = ${TradeStatus.Open} AND t.broker_ticket IS NOT NULL
 AND t.broker_source IN (SELECT jsonb_array_elements_text(${SYNC_SOURCES}::jsonb))
 LIMIT 1 ON CONFLICT DO NOTHING`,
	);

/** The files go first. When that fails, the trade stays expired and the next day tries again. */
async function removeExpired(id: number) {
	const [claimed] = await db
		.update(trades)
		// Waits for a restore that runs now, and stops one that comes after it.
		.set({ deletedAt: sql`least(${trades.deletedAt}, ${expiredNow})` })
		.where(and(eq(trades.id, id), isExpired))
		.returning({ userId: trades.userId, screenshots: trades.screenshots });
	if (!claimed) return;
	const { userId, screenshots } = claimed;
	if (hasStorage()) await deleteGcpPrefix(tradeObjectPrefix(userId, id));
	else if (screenshots?.length)
		throw new Error("The screenshot storage is not set up.");
	await db.batch([
		keepRemovedTicket(id),
		db.delete(trades).where(and(eq(trades.id, id), isExpired)),
	]);
}

async function tryRemove(id: number) {
	try {
		await removeExpired(id);
		return true;
	} catch (error) {
		// The cause has no query parameters, so no trade data goes to the log.
		console.error(
			`Deleted trade ${id} was not removed. The next daily run tries again.`,
			error instanceof Error ? (error.cause ?? error.message) : "",
		);
		return false;
	}
}

/** The trades of every user that are in the bin for more than 30 days. The cron job runs it. */
export async function removeExpiredTrades() {
	const deadline = Date.now() + TIME_BUDGET_MS;
	const waiting = await db
		.select({ id: trades.id })
		.from(trades)
		.where(isExpired)
		.orderBy(asc(trades.deletedAt), asc(trades.id));
	const total = waiting.length;
	let failed = 0;
	while (waiting.length && Date.now() < deadline) {
		const results = await Promise.all(
			waiting.splice(0, PARALLEL).map(({ id }) => tryRemove(id)),
		);
		failed += results.filter((isRemoved) => !isRemoved).length;
	}
	return {
		removed: total - waiting.length - failed,
		failed,
		left: waiting.length,
	};
}

/** From this moment the trade cannot come back. If its files cannot go now, the daily run removes them. */
export async function deleteForGood(userId: string, id: number) {
	const [expired] = await db
		.update(trades)
		.set({ deletedAt: expiredNow })
		.where(and(ownedTradeOrDeleted(userId, id), isRestorable))
		.returning({ id: trades.id });
	if (!expired)
		throw new Error("This trade is not in Deleted trades any more.");
	await tryRemove(id);
}
