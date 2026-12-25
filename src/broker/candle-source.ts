import type { BrokerConnection } from "@/db/broker-connections";
import type { loadCandleTrade } from "@/db/trade-candles";
import { loadPositionDeals } from "@/db/trade-candles";
import { type BinanceDeal, BinanceDealType } from "@/lib/binance-ledger";
import { replaySymbol } from "@/lib/binance-positions";
import { Broker } from "@/lib/broker";
import type { LedgerDeal, StoredDeal } from "@/lib/broker-ledger";
import { ExnessDealType } from "@/lib/exness-rows";
import { BROKER_SYNC_SOURCES, isSyncSource } from "@/lib/import-record";
import { ExecutionKind } from "@/lib/position";
import { TradeSide } from "@/lib/trade";
import {
	type Candle,
	type CandleFill,
	CandlePrice,
	CandleSize,
} from "@/lib/trade-candles";
import { readBinanceCandles } from "./binance-client";
import { BrokerError } from "./broker-error";
import { credentialScope, decryptBrokerKey } from "./credentials";
import { createExnessClient, type HistoryRange } from "./exness-client";

type CandleTrade = Awaited<ReturnType<typeof loadCandleTrade>>;

const DAY_MS = CandleSize.OneDay;
const YEAR_MS = 365 * DAY_MS;

const BINANCE_INTERVAL: Record<CandleSize, string> = {
	[CandleSize.OneMinute]: "1m",
	[CandleSize.ThreeMinutes]: "3m",
	[CandleSize.FiveMinutes]: "5m",
	[CandleSize.FifteenMinutes]: "15m",
	[CandleSize.ThirtyMinutes]: "30m",
	[CandleSize.OneHour]: "1h",
	[CandleSize.TwoHours]: "2h",
	[CandleSize.FourHours]: "4h",
	[CandleSize.OneDay]: "1d",
	[CandleSize.OneWeek]: "1w",
};

/** Exness keeps small candles for a limited time: https://www.exness-api.com/reference/trading/get-candle-history.md */
const EXNESS_TIMEFRAME: Record<CandleSize, { name: string; years: number }> = {
	[CandleSize.OneMinute]: { name: "M1", years: 1 },
	[CandleSize.ThreeMinutes]: { name: "M3", years: 1 },
	[CandleSize.FiveMinutes]: { name: "M5", years: 2 },
	[CandleSize.FifteenMinutes]: { name: "M15", years: 3 },
	[CandleSize.ThirtyMinutes]: { name: "M30", years: 3 },
	[CandleSize.OneHour]: { name: "H1", years: Number.POSITIVE_INFINITY },
	[CandleSize.TwoHours]: { name: "H2", years: Number.POSITIVE_INFINITY },
	[CandleSize.FourHours]: { name: "H4", years: Number.POSITIVE_INFINITY },
	[CandleSize.OneDay]: { name: "D1", years: Number.POSITIVE_INFINITY },
	[CandleSize.OneWeek]: { name: "W1", years: Number.POSITIVE_INFINITY },
};

export const candlePriceOf = (broker: Broker, side: TradeSide) => {
	if (broker === Broker.Binance) return CandlePrice.Last;
	return side === TradeSide.Long ? CandlePrice.Bid : CandlePrice.Ask;
};

export const hasHistory = (
	broker: Broker,
	size: CandleSize,
	from: number,
	now: number,
) =>
	broker === Broker.Binance ||
	now - from < EXNESS_TIMEFRAME[size].years * YEAR_MS;

/** The fills of one Binance position. The journal keeps only their average. */
async function binanceFills(
	connectionId: number,
	symbol: string,
	ticket: string,
): Promise<CandleFill[]> {
	const rows = await loadPositionDeals(connectionId, [symbol]);
	const deals = rows
		.map((row) => ({
			...(row.deal as BinanceDeal),
			storedAt: row.storedAt.getTime(),
			isProcessed: true,
		}))
		.filter(
			(deal) =>
				deal.symbol === symbol &&
				(deal.type === BinanceDealType.Fill ||
					deal.type === BinanceDealType.Start),
		) satisfies StoredDeal<BinanceDeal>[];
	const effects = [...replaySymbol(deals).fills.values()];
	// The ledger does not have the first fills of a position that is older than itself.
	const isIncomplete = effects.some(({ closes, opens }) =>
		[closes, opens].some((one) => one?.ticket === ticket && one.isFromStart),
	);
	if (isIncomplete) return [];
	return effects.flatMap(({ fill, closes, opens }) => {
		const isExit = closes?.ticket === ticket;
		if (!fill.price || (!isExit && opens?.ticket !== ticket)) return [];
		return [
			{
				kind: isExit ? ExecutionKind.Exit : ExecutionKind.Entry,
				at: fill.time,
				price: fill.price,
			},
		];
	});
}

const EXNESS_DEAL_KIND: Record<string, ExecutionKind | undefined> = {
	[ExnessDealType.Open]: ExecutionKind.Entry,
	[ExnessDealType.Close]: ExecutionKind.Exit,
};
/** A file or the edit form can leave out the seconds. */
const TIME_ROUNDING_MS = CandleSize.OneMinute;

/** The deal of a fill, with the price and the exact time that the broker has. */
function confirmedFill(
	{ kind, executedAt, price }: CandleTrade["fills"][number],
	deals: LedgerDeal[],
): CandleFill[] {
	const distance = (deal: LedgerDeal) =>
		Math.abs(Date.parse(deal.time) - new Date(executedAt).getTime());
	const [nearest] = deals
		.filter(
			(deal) =>
				EXNESS_DEAL_KIND[deal.type] === kind &&
				Number(deal.price) === Number(price) &&
				distance(deal) < TIME_ROUNDING_MS,
		)
		.sort((a, b) => distance(a) - distance(b));
	return nearest ? [{ kind, at: nearest.time, price }] : [];
}

/**
 * The fills as the ledger of this Exness account has them. Empty when it does not have
 * each position under the same instrument and each fill: the trader can edit a trade in
 * the journal, and edited values would make false sentences.
 */
async function exnessFills(
	connectionId: number,
	{ legs, fills }: Pick<CandleTrade, "legs" | "fills">,
): Promise<CandleFill[]> {
	const tickets = legs.flatMap((leg) => leg.brokerTicket ?? []);
	const rows = await loadPositionDeals(connectionId, tickets);
	const hasLegs = legs.every((leg) =>
		rows.some(
			(row) =>
				row.positionId === leg.brokerTicket && row.deal.symbol === leg.symbol,
		),
	);
	const deals = rows.map((row) => row.deal);
	const confirmed = fills.flatMap((fill) => confirmedFill(fill, deals));
	return hasLegs && confirmed.length === fills.length ? confirmed : [];
}

/**
 * The connection that made this trade and its fills. Null when the ledger of the
 * connection does not have the trade: then nothing proves which prices belong to it.
 */
export async function findCandleSource({
	trade,
	fills,
	connection,
	legs,
}: CandleTrade): Promise<{
	connection: BrokerConnection;
	fills: CandleFill[];
} | null> {
	if (!connection || !legs.length) return null;
	const source = BROKER_SYNC_SOURCES[connection.broker];
	const isOfBroker = legs.every(
		(leg) =>
			leg.brokerTicket &&
			leg.symbol === trade.symbol &&
			// An Exness file has the tickets of Exness, so the ledger can confirm them.
			(leg.brokerSource === source ||
				(connection.broker === Broker.Exness &&
					!isSyncSource(leg.brokerSource))),
	);
	if (!isOfBroker) return null;
	let own: CandleFill[] = [];
	if (connection.broker === Broker.Exness)
		own = await exnessFills(connection.id, { legs, fills });
	else if (trade.brokerTicket)
		own = await binanceFills(connection.id, trade.symbol, trade.brokerTicket);
	return own.length ? { connection, fills: own } : null;
}

type CandleRequest = {
	connection: BrokerConnection;
	symbol: string;
	size: CandleSize;
	price: CandlePrice;
	range: HistoryRange;
};

async function readExness({
	connection,
	symbol,
	size,
	price,
	range,
}: CandleRequest): Promise<Candle[]> {
	const key = decryptBrokerKey(
		connection.encryptedKey,
		credentialScope(connection.userId, connection.externalAccountId),
	);
	if (!key) throw new BrokerError("JotTrade cannot read the saved key.", true);
	const candles = await createExnessClient(
		key,
		connection.externalAccountId,
	).candles(
		symbol,
		{
			timeframe: EXNESS_TIMEFRAME[size].name,
			price: price === CandlePrice.Ask ? "ask" : "bid",
		},
		range,
	);
	return candles.map((one) => [
		Date.parse(one.time),
		one.open,
		one.high,
		one.low,
		one.close,
	]);
}

async function readBinance({
	symbol,
	size,
	range,
}: CandleRequest): Promise<Candle[]> {
	const candles = await readBinanceCandles(
		symbol,
		BINANCE_INTERVAL[size],
		range,
	);
	return candles.map(([start, open, high, low, close]) => [
		start,
		open,
		high,
		low,
		close,
	]);
}

const isSound = ([, open, high, low, close]: Candle) =>
	high >= Math.max(open, close) && low <= Math.min(open, close);

/** One request to the broker. It returns only candles that the broker sent for this time. */
export async function readCandles(request: CandleRequest): Promise<Candle[]> {
	const { broker } = request.connection;
	const { from, to } = request.range;
	const candles = await (broker === Broker.Exness
		? readExness(request)
		: readBinance(request));
	if (!candles.every(isSound))
		throw new BrokerError("The broker sent candles that make no sense.");
	return candles
		.filter(([start]) => start >= from.getTime() && start < to.getTime())
		.sort((a, b) => a[0] - b[0]);
}
