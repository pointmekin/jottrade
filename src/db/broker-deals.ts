import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
	brokerConnections,
	brokerDeals,
	type importBatches,
	importIdentities,
	trades,
} from "@/db/schema";
import { type BinanceDeal, BinanceDealType } from "@/lib/binance-ledger";
import { Broker } from "@/lib/broker";
import {
	BROKER_RECORD_COLUMN,
	type KnownEntry,
	type LedgerDeal,
	type StoredDeal,
} from "@/lib/broker-ledger";
import { ImportAction, type ImportCommitPlan } from "@/lib/import-batch";
import { TradeStatus } from "@/lib/trade";

const INSERT_CHUNK = 500;

/** Adds the deals that the ledger does not have. A deal never changes at the broker. */
export async function storeDeals(connectionId: number, deals: LedgerDeal[]) {
	const chunks = Array.from(
		{ length: Math.ceil(deals.length / INSERT_CHUNK) },
		(_, index) => deals.slice(index * INSERT_CHUNK, (index + 1) * INSERT_CHUNK),
	);
	const [first, ...rest] = chunks.map((chunk) =>
		db
			.insert(brokerDeals)
			.values(
				chunk.map((deal) => ({
					connectionId,
					dealId: deal.dealId,
					positionId: deal.positionId,
					deal,
				})),
			)
			.onConflictDoNothing(),
	);
	if (first) await db.batch([first, ...rest]);
}

const dealColumns = {
	deal: brokerDeals.deal,
	storedAt: brokerDeals.storedAt,
	processedAt: brokerDeals.processedAt,
};

const toStoredDeal = <T extends LedgerDeal>({
	deal,
	storedAt,
	processedAt,
}: Pick<
	typeof brokerDeals.$inferSelect,
	keyof typeof dealColumns
>): StoredDeal<T> => ({
	// Each broker stores and reads only its own type of deal.
	...(deal as T),
	storedAt: storedAt.getTime(),
	isProcessed: processedAt !== null,
});

/**
 * The deals that the journal does not have yet, with every other deal of the
 * same positions and of the open positions, which the charges depend on.
 */
export async function loadPendingDeals<T extends LedgerDeal = LedgerDeal>(
	connectionId: number,
	openPositionIds: string[],
): Promise<StoredDeal<T>[]> {
	const pending = db
		.select({ positionId: brokerDeals.positionId })
		.from(brokerDeals)
		.where(
			and(
				eq(brokerDeals.connectionId, connectionId),
				isNull(brokerDeals.processedAt),
			),
		);
	const rows = await db
		.select(dealColumns)
		.from(brokerDeals)
		.where(
			and(
				eq(brokerDeals.connectionId, connectionId),
				or(
					isNull(brokerDeals.processedAt),
					inArray(brokerDeals.positionId, pending),
					openPositionIds.length
						? inArray(brokerDeals.positionId, openPositionIds)
						: undefined,
				),
			),
		)
		.orderBy(asc(brokerDeals.id));
	return rows.map((row) => toStoredDeal<T>(row));
}

/** Each trade of the Binance connections of some accounts, with the start sizes. */
export async function loadBinanceFills(
	userId: string,
	portfolioIds: number[],
	symbol?: string,
) {
	const rows = await db
		.select({ ...dealColumns, portfolioId: brokerConnections.portfolioId })
		.from(brokerDeals)
		.innerJoin(
			brokerConnections,
			eq(brokerConnections.id, brokerDeals.connectionId),
		)
		.where(
			and(
				eq(brokerConnections.userId, userId),
				eq(brokerConnections.broker, Broker.Binance),
				inArray(brokerConnections.portfolioId, portfolioIds),
				symbol === undefined ? undefined : eq(brokerDeals.positionId, symbol),
				inArray(sql`${brokerDeals.deal}->>'type'`, [
					BinanceDealType.Fill,
					BinanceDealType.Start,
				]),
			),
		)
		.orderBy(asc(brokerDeals.id));
	return rows.map(({ portfolioId, ...row }) => ({
		portfolioId,
		deal: toStoredDeal<BinanceDeal>(row),
	}));
}

/** Entries of positions that opened before the ledger starts, from the journal itself. */
export async function loadKnownEntries(
	userId: string,
	portfolioId: number,
	positionIds: string[],
): Promise<Map<string, KnownEntry>> {
	if (!positionIds.length) return new Map();
	const rows = await db
		.select({
			ticket: trades.brokerTicket,
			time: trades.entryDate,
			price: trades.entryPrice,
		})
		.from(trades)
		.where(
			and(
				eq(trades.userId, userId),
				eq(trades.portfolioId, portfolioId),
				inArray(trades.brokerTicket, positionIds),
			),
		);
	return new Map(
		rows.flatMap(({ ticket, time, price }) =>
			ticket && price ? [[ticket, { time: time.toISOString(), price }]] : [],
		),
	);
}

/** The tickets of the open trades that an earlier connection made, by symbol and side. */
export async function loadOpenTickets(
	userId: string,
	portfolioId: number,
	brokerSource: string,
): Promise<Map<string, string>> {
	const rows = await db
		.select({
			symbol: trades.symbol,
			side: trades.side,
			ticket: trades.brokerTicket,
		})
		.from(trades)
		.where(
			and(
				eq(trades.userId, userId),
				eq(trades.portfolioId, portfolioId),
				eq(trades.brokerSource, brokerSource),
				eq(trades.status, TradeStatus.Open),
			),
		);
	return new Map(
		rows.flatMap(({ symbol, side, ticket }) =>
			ticket ? [[`${symbol}:${side}`, ticket]] : [],
		),
	);
}

/** Fees that were paid from another asset than the balance. Zero or negative. */
export async function readOutsideFees(connectionId: number): Promise<string> {
	const [row] = await db
		.select({
			total: sql<string>`COALESCE(SUM((${brokerDeals.deal}->>'profit')::numeric), 0)::text`,
		})
		.from(brokerDeals)
		.where(
			and(
				eq(brokerDeals.connectionId, connectionId),
				sql`${brokerDeals.deal}->>'isOutsideBalance' = 'true'`,
			),
		);
	return row.total;
}

export async function markDealsProcessed(
	connectionId: number,
	dealIds: string[],
) {
	if (!dealIds.length) return;
	await db
		.update(brokerDeals)
		.set({ processedAt: sql`now()` })
		.where(
			and(
				eq(brokerDeals.connectionId, connectionId),
				isNull(brokerDeals.processedAt),
				inArray(brokerDeals.dealId, dealIds),
			),
		);
}

/** `<account>:<deal>` → deal. The row of an open position has no deal, so its ID matches nothing. */
export const dealIdOf = (recordId: string | undefined) =>
	recordId?.split(":").slice(1).join(":") ?? "";

/** After a review, the next sync must not ask about the same rows again. */
export async function recordReviewDecisions(
	batch: typeof importBatches.$inferSelect,
	connectionId: number,
	plan: ImportCommitPlan[],
) {
	const excluded = plan.flatMap((item) =>
		item.action === ImportAction.Exclude && item.fingerprint
			? [item.fingerprint]
			: [],
	);
	if (excluded.length)
		await db
			.insert(importIdentities)
			.values(
				excluded.map((fingerprint) => ({
					userId: batch.userId,
					portfolioId: batch.portfolioId,
					kind: batch.kind,
					fingerprint,
					recordedRecordId: 0,
					state: "undone",
					batchId: batch.id,
				})),
			)
			.onConflictDoNothing();
	await markDealsProcessed(
		connectionId,
		plan.map((item) => dealIdOf(item.source[BROKER_RECORD_COLUMN])),
	);
}
