import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
	brokerConnections,
	brokerPositionPrices,
	portfolios,
	trades,
} from "@/db/schema";
import { liveTrade, positionRow } from "@/db/trade-filter";
import { Broker } from "@/lib/broker";
import { DEFAULT_CURRENCY } from "@/lib/currency";
import { BROKER_SYNC_SOURCES } from "@/lib/import-record";
import {
	type OpenPositionPrice,
	PriceGap,
	type PriceReading,
} from "@/lib/open-position";
import { TradeStatus } from "@/lib/trade";

export type TicketPrice = PriceReading & { ticket: string };

/** Replaces all prices of a connection, so a position that closed keeps none. */
export async function savePositionPrices(
	connectionId: number,
	currency: string,
	prices: TicketPrice[],
) {
	const clear = db
		.delete(brokerPositionPrices)
		.where(eq(brokerPositionPrices.connectionId, connectionId));
	if (!prices.length) {
		await clear;
		return;
	}
	await db.batch([
		clear,
		db
			.insert(brokerPositionPrices)
			.values(prices.map((item) => ({ ...item, connectionId, currency }))),
	]);
}

const brokerOf = (source: string) =>
	Object.values(Broker).find(
		(broker) => BROKER_SYNC_SOURCES[broker] === source,
	) ?? null;

type PositionRow = {
	source: string | null;
	accountCurrency: string | null;
	connectionId: number | null;
	connectedBroker: Broker | null;
	reading: typeof brokerPositionPrices.$inferSelect | null;
};

function toPositionPrice(row: PositionRow): OpenPositionPrice {
	const { source, connectionId, reading } = row;
	const broker = source ? brokerOf(source) : null;
	const missing = (
		gap: PriceGap,
		connection: number | null = null,
	): OpenPositionPrice => ({
		price: null,
		floatingResult: null,
		readAt: null,
		gap,
		broker,
		connectionId: connection,
	});
	if (!source) return missing(PriceGap.Manual);
	if (!broker) return missing(PriceGap.FromFile);
	if (connectionId === null || row.connectedBroker !== broker)
		return missing(PriceGap.Disconnected);
	if (!reading) return missing(PriceGap.NotRead, connectionId);
	const isOtherCurrency =
		reading.floatingResult !== null &&
		reading.currency !== (row.accountCurrency ?? DEFAULT_CURRENCY);
	return {
		price: reading.price,
		floatingResult: isOtherCurrency ? null : reading.floatingResult,
		readAt: reading.readAt.toISOString(),
		gap: isOtherCurrency ? PriceGap.OtherCurrency : reading.gap,
		broker,
		connectionId,
	};
}

/** The last price of each open trade of the account, or why it has none. */
export async function readOpenPrices(
	userId: string,
	portfolioId: number,
	tradeId?: number,
) {
	const rows = await db
		.select({
			id: trades.id,
			source: trades.brokerSource,
			accountCurrency: portfolios.currency,
			connectionId: brokerConnections.id,
			connectedBroker: brokerConnections.broker,
			reading: brokerPositionPrices,
		})
		.from(trades)
		.innerJoin(portfolios, eq(portfolios.id, trades.portfolioId))
		.leftJoin(
			brokerConnections,
			and(
				eq(brokerConnections.portfolioId, trades.portfolioId),
				eq(brokerConnections.userId, trades.userId),
			),
		)
		.leftJoin(
			brokerPositionPrices,
			and(
				eq(brokerPositionPrices.connectionId, brokerConnections.id),
				eq(brokerPositionPrices.ticket, trades.brokerTicket),
			),
		)
		.where(
			and(
				tradeId === undefined
					? positionRow
					: and(liveTrade, eq(trades.id, tradeId)),
				eq(trades.portfolioId, portfolioId),
				eq(trades.userId, userId),
				eq(trades.status, TradeStatus.Open),
			),
		);
	return new Map(rows.map((row) => [row.id, toPositionPrice(row)]));
}

/** The last price of an open trade, or why it has none. Null for a trade that is not open. */
export async function readOpenPosition(
	userId: string,
	portfolioId: number,
	tradeId: number,
): Promise<OpenPositionPrice | null> {
	const prices = await readOpenPrices(userId, portfolioId, tradeId);
	return prices.get(tradeId) ?? null;
}

/** The floating results of open trades in one read. A trade without a usable result is not in the map. */
export async function readFloatingResults(userId: string, tradeIds: number[]) {
	if (!tradeIds.length) return new Map<number, string>();
	const rows = await db
		.select({
			id: trades.id,
			source: trades.brokerSource,
			broker: brokerConnections.broker,
			accountCurrency: portfolios.currency,
			currency: brokerPositionPrices.currency,
			floatingResult: brokerPositionPrices.floatingResult,
		})
		.from(trades)
		.innerJoin(portfolios, eq(portfolios.id, trades.portfolioId))
		.innerJoin(
			brokerConnections,
			and(
				eq(brokerConnections.portfolioId, trades.portfolioId),
				eq(brokerConnections.userId, trades.userId),
			),
		)
		.innerJoin(
			brokerPositionPrices,
			and(
				eq(brokerPositionPrices.connectionId, brokerConnections.id),
				eq(brokerPositionPrices.ticket, trades.brokerTicket),
			),
		)
		.where(
			and(
				liveTrade,
				inArray(trades.id, tradeIds),
				eq(trades.userId, userId),
				eq(trades.status, TradeStatus.Open),
			),
		);
	return new Map(
		rows.flatMap((row) =>
			row.floatingResult !== null &&
			row.source !== null &&
			brokerOf(row.source) === row.broker &&
			row.currency === (row.accountCurrency ?? DEFAULT_CURRENCY)
				? [[row.id, row.floatingResult] as const]
				: [],
		),
	);
}
