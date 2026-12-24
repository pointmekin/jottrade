import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import {
	brokerConnections,
	brokerPositionPrices,
	portfolios,
	trades,
} from "@/db/schema";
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

/** The last price of an open trade, or why it has none. Null for a trade that is not open. */
export async function readOpenPosition(
	userId: string,
	portfolioId: number,
	tradeId: number,
): Promise<OpenPositionPrice | null> {
	const [row] = await db
		.select({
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
				eq(trades.id, tradeId),
				eq(trades.portfolioId, portfolioId),
				eq(trades.userId, userId),
				eq(trades.status, TradeStatus.Open),
			),
		);
	if (!row) return null;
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
