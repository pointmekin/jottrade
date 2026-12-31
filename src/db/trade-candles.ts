import { and, asc, eq, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { loadPosition } from "@/db/positions";
import { inOwnAccount } from "@/db/sample-rows";
import {
	brokerConnections,
	brokerDeals,
	tradeCandles,
	trades,
} from "@/db/schema";
import { liveTrade } from "@/db/trade-filter";
import { Broker } from "@/lib/broker";
import type { Candle } from "@/lib/trade-candles";

/** Longer than a read can take, so a crashed read does not block the chart. */
const LEASE_MS = 15_000;
/** A running sync needs the rate limit more than a chart does. */
const SLOT = sql`CASE WHEN ${brokerConnections.syncStartedAt} > now() - interval '6 minutes' THEN interval '3 seconds' ELSE interval '500 milliseconds' END`;

/** The trade, its fills and the connections of this user that can have its prices. It throws when the trade is not of this user. */
export async function loadCandleTrade(userId: string, tradeId: number) {
	const { trade, fills } = await loadPosition(userId, tradeId);
	const [connections, legs] = await Promise.all([
		db
			.select()
			.from(brokerConnections)
			.where(
				and(
					eq(brokerConnections.userId, userId),
					// Real prices do not agree with an invented trade.
					inOwnAccount(trade.portfolioId),
					or(
						eq(brokerConnections.portfolioId, trade.portfolioId),
						eq(brokerConnections.broker, Broker.Exness),
					),
				),
			)
			.orderBy(asc(brokerConnections.id)),
		// A grouped position has no ticket. The rows that it was made from have one each.
		trade.brokerTicket || !trade.executionCount
			? [trade]
			: db
					.select({
						id: trades.id,
						symbol: trades.symbol,
						brokerSource: trades.brokerSource,
						brokerTicket: trades.brokerTicket,
					})
					.from(trades)
					.where(
						and(
							liveTrade,
							eq(trades.groupedIntoId, tradeId),
							eq(trades.userId, userId),
						),
					),
	]);
	return { trade, fills, connections, legs };
}

/** The deals of these positions in the ledger of one connection. */
export function loadPositionDeals(connectionId: number, positionIds: string[]) {
	return db
		.select({
			positionId: brokerDeals.positionId,
			deal: brokerDeals.deal,
			storedAt: brokerDeals.storedAt,
		})
		.from(brokerDeals)
		.where(
			and(
				eq(brokerDeals.connectionId, connectionId),
				inArray(brokerDeals.positionId, positionIds),
			),
		)
		.orderBy(asc(brokerDeals.id));
}

type Request = { tradeId: number; connectionId: number; request: string };

const sameRequest = ({ tradeId, connectionId, request }: Request) =>
	and(
		eq(tradeCandles.tradeId, tradeId),
		eq(tradeCandles.connectionId, connectionId),
		eq(tradeCandles.request, request),
	);

export type StoredCandles = {
	candles: Candle[];
	readAt: Date;
	isFresh: boolean;
};

export async function readStoredCandles(
	request: Request,
): Promise<StoredCandles | null> {
	const [row] = await db
		.select()
		.from(tradeCandles)
		.where(sameRequest(request));
	if (!row?.candles || !row.readAt) return null;
	return {
		candles: row.candles,
		readAt: row.readAt,
		isFresh: row.expiresAt === null || row.expiresAt.getTime() > Date.now(),
	};
}

/** Takes the turn of one connection. Without it, the answer says how long the source rests. */
export async function takeCandleSlot(connectionId: number) {
	const isThis = eq(brokerConnections.id, connectionId);
	const taken = await db
		.update(brokerConnections)
		.set({ candlesAfter: sql`clock_timestamp() + ${SLOT}` })
		.where(
			and(
				isThis,
				or(
					isNull(brokerConnections.candlesAfter),
					lte(brokerConnections.candlesAfter, sql`clock_timestamp()`),
				),
			),
		)
		.returning({ id: brokerConnections.id });
	if (taken.length) return { isTaken: true, waitMs: 0 };
	const [row] = await db
		.select({ after: brokerConnections.candlesAfter })
		.from(brokerConnections)
		.where(isThis);
	return {
		isTaken: false,
		waitMs: (row?.after?.getTime() ?? 0) - Date.now(),
	};
}

/** A longer rest that another chart set stays. */
export const restCandleSource = (connectionId: number, ms: number) =>
	db
		.update(brokerConnections)
		.set({
			candlesAfter: sql`greatest(${brokerConnections.candlesAfter}, ${new Date(Date.now() + ms).toISOString()}::timestamptz)`,
		})
		.where(eq(brokerConnections.id, connectionId));

/** Takes the only read of this trade. Null when another visit reads it, or has just done so. */
export async function claimCandleRead(request: Request): Promise<Date | null> {
	const claimedAt = new Date();
	const claimed = await db
		.insert(tradeCandles)
		.values({ ...request, claimedAt })
		.onConflictDoUpdate({
			target: tradeCandles.tradeId,
			set: {
				...request,
				claimedAt,
				// The old candles stay only when they answer the same request.
				candles: sql`CASE WHEN ${tradeCandles.request} = ${request.request} THEN ${tradeCandles.candles} END`,
			},
			setWhere: and(
				or(
					isNull(tradeCandles.claimedAt),
					lte(tradeCandles.claimedAt, new Date(claimedAt.getTime() - LEASE_MS)),
				),
				or(
					ne(tradeCandles.request, request.request),
					isNull(tradeCandles.candles),
					lte(tradeCandles.expiresAt, claimedAt),
				),
			),
		})
		.returning({ tradeId: tradeCandles.tradeId });
	return claimed.length ? claimedAt : null;
}

const claimedBy = (request: Request, claimedAt: Date) =>
	and(sameRequest(request), eq(tradeCandles.claimedAt, claimedAt));

export const saveCandles = (
	request: Request,
	claimedAt: Date,
	values: { candles: Candle[]; readAt: Date; expiresAt: Date | null },
) =>
	db
		.update(tradeCandles)
		.set({ ...values, claimedAt: null })
		.where(claimedBy(request, claimedAt));

/** Ends a read that failed, so the next visit can try. */
export const releaseCandleRead = (request: Request, claimedAt: Date) =>
	db
		.update(tradeCandles)
		.set({ claimedAt: null })
		.where(claimedBy(request, claimedAt));
