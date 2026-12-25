import type { BrokerConnection } from "@/db/broker-connections";
import {
	claimCandleRead,
	loadCandleTrade,
	readStoredCandles,
	releaseCandleRead,
	restCandleSource,
	type StoredCandles,
	saveCandles,
	takeCandleSlot,
} from "@/db/trade-candles";
import { Broker } from "@/lib/broker";
import { BrokerConnectionStatus } from "@/lib/broker-connection";
import { recordingBroker } from "@/lib/import-record";
import { ExecutionKind } from "@/lib/position";
import { TradeStatus } from "@/lib/trade";
import {
	agreesWithFills,
	CANDLE_SIZE_NAME,
	type Candle,
	type CandleAnswer,
	type CandleFill,
	CandleFix,
	CandleSize,
	CandleStatus,
	candleRange,
	coversTime,
	type TradeCandles,
} from "@/lib/trade-candles";
import { BrokerError, BrokerErrorCause } from "./broker-error";
import {
	candleConnection,
	candlePriceOf,
	findCandleSource,
	hasHistory,
	readCandles,
} from "./candle-source";

/** A broker can write the last candle a little late. */
const SETTLE_MS = 2 * CandleSize.OneMinute;
const MIN_FRESH_MS = CandleSize.OneMinute;
const MAX_FRESH_MS = CandleSize.FifteenMinutes;
const EMPTY_FRESH_MS = CandleSize.OneDay;
const REST_AFTER_LIMIT_MS = 60_000;
/** Below MAX_TURN_MS, so one failed chart makes the other charts of its connection wait, not fail. */
const REST_AFTER_FAILURE_MS = 3000;
/** A longer rest than this is a problem at the source, not the turn of another chart. */
const MAX_TURN_MS = 5000;
/** How old a trade can be for a new connection. Binance needs the fills, and this is a day less than it keeps them. */
const RECONNECT_DAYS: Record<Broker, number> = {
	[Broker.Exness]: Number.POSITIVE_INFINITY,
	[Broker.Binance]: 87,
};

type LoadedTrade = Awaited<ReturnType<typeof loadCandleTrade>>;

const NO_CANDLES: CandleAnswer = { status: CandleStatus.None, fix: null };

const keyAnswer = (broker: Broker): CandleAnswer => ({
	status: CandleStatus.None,
	fix: { kind: CandleFix.NewKey, broker },
});

/** Without a connection, a new one helps only for a trade that it can still read. */
function answerWithoutSource(loaded: LoadedTrade): CandleAnswer {
	const { trade } = loaded;
	const broker = recordingBroker(trade.brokerSource);
	if (candleConnection(loaded) || !broker) return NO_CANDLES;
	const age = Date.now() - trade.entryDate.getTime();
	return age < RECONNECT_DAYS[broker] * CandleSize.OneDay
		? {
				status: CandleStatus.None,
				fix: { kind: CandleFix.Reconnect, broker },
			}
		: NO_CANDLES;
}

function tradeTimes({ trade }: LoadedTrade, fills: CandleFill[], now: number) {
	const times = (kind: ExecutionKind) =>
		fills.flatMap((fill) => (fill.kind === kind ? [Date.parse(fill.at)] : []));
	const entries = times(ExecutionKind.Entry);
	if (!entries.length) return null;
	const start = Math.min(...entries);
	if (trade.status === TradeStatus.Open) return { start, end: now };
	const exits = times(ExecutionKind.Exit);
	return exits.length ? { start, end: Math.max(...exits, start) } : null;
}

type Plan = {
	request: { tradeId: number; connectionId: number; request: string };
	connection: BrokerConnection;
	symbol: string;
	isOpen: boolean;
	isConfirmed: boolean;
	chart: Pick<
		TradeCandles,
		"broker" | "size" | "price" | "fills" | "from" | "to"
	>;
};

async function planChart(
	loaded: LoadedTrade,
	now: number,
): Promise<Plan | null> {
	const { trade } = loaded;
	const source = await findCandleSource(loaded);
	const times = source && tradeTimes(loaded, source.fills, now);
	if (!source || !times) return null;
	const { connection, fills, isConfirmed } = source;
	const { broker } = connection;
	const range = candleRange(times.start, times.end, (size, from) =>
		hasHistory(broker, size, from, now),
	);
	if (!range) return null;
	const isOpen = trade.status === TradeStatus.Open;
	const price = candlePriceOf(broker, trade.side);
	return {
		request: {
			tradeId: trade.id,
			connectionId: connection.id,
			// An open trade has no end yet, so its candles grow old by time alone.
			request: [
				trade.symbol,
				price,
				range.size,
				range.from,
				isOpen ? "open" : range.to,
			].join(":"),
		},
		connection,
		symbol: trade.symbol,
		isOpen,
		isConfirmed,
		chart: { broker, price, fills, ...range },
	};
}

/** Null for candles that can never change. */
function expiryOf(
	{ chart, isOpen }: Plan,
	candles: Candle[],
	readAt: number,
): Date | null {
	const isOver = !isOpen && chart.to + SETTLE_MS <= readAt;
	const fresh = Math.min(Math.max(chart.size, MIN_FRESH_MS), MAX_FRESH_MS);
	if (!isOver) return new Date(readAt + fresh);
	// A fill without a candle means that the broker did not send all of them.
	const isComplete = chart.fills.every((fill) =>
		candles.some((one) => coversTime(one, chart.size, Date.parse(fill.at))),
	);
	return isComplete ? null : new Date(readAt + EMPTY_FRESH_MS);
}

function toAnswer(
	{ chart, isConfirmed }: Plan,
	{ candles, ...stored }: StoredCandles,
): CandleAnswer {
	if (!candles.length) return NO_CANDLES;
	// Another instrument or a wrong time must not look like the prices of this trade.
	if (!isConfirmed && !agreesWithFills({ ...chart, candles }))
		return NO_CANDLES;
	const readAt = stored.readAt.getTime();
	return {
		status: CandleStatus.Ready,
		chart: { ...chart, candles, readAt, to: Math.min(chart.to, readAt) },
	};
}

async function readFromBroker(
	plan: Plan,
	claimedAt: Date,
	stored: StoredCandles | null,
) {
	const { connection, symbol, chart, request } = plan;
	try {
		const readAt = new Date();
		const candles = await readCandles({
			connection,
			symbol,
			size: chart.size,
			price: chart.price,
			range: {
				from: new Date(chart.from),
				to: new Date(Math.min(chart.to, readAt.getTime())),
			},
		}).catch((error: unknown) => {
			if (
				error instanceof BrokerError &&
				error.reason === BrokerErrorCause.NoData
			)
				return [];
			throw error;
		});
		if (!candles.length && stored?.candles.length) {
			// The stored candles prove that this time has prices, so the empty answer is not final.
			await saveCandles(request, claimedAt, {
				candles: stored.candles,
				readAt: stored.readAt,
				expiresAt: new Date(readAt.getTime() + MAX_FRESH_MS),
			});
			return toAnswer(plan, stored);
		}
		await saveCandles(request, claimedAt, {
			candles,
			readAt,
			expiresAt: expiryOf(plan, candles, readAt.getTime()),
		});
		return toAnswer(plan, { candles, readAt, isFresh: true });
	} catch (error) {
		await releaseCandleRead(request, claimedAt);
		if (!(error instanceof BrokerError)) throw error;
		console.error(
			`Candle read failed: ${chart.broker} connection ${connection.id}, ${CANDLE_SIZE_NAME[chart.size]} candles`,
			error.detail ?? error.message,
		);
		await restCandleSource(
			connection.id,
			error.reason === BrokerErrorCause.RateLimit
				? REST_AFTER_LIMIT_MS
				: REST_AFTER_FAILURE_MS,
		);
		return error.isKeyProblem ? keyAnswer(chart.broker) : null;
	}
}

/** The candles around one trade, from the cache or with one request to its broker. */
export async function loadTradeCandles(
	userId: string,
	tradeId: number,
): Promise<CandleAnswer> {
	// Checks the owner. Nothing about prices is read before it.
	const loaded = await loadCandleTrade(userId, tradeId);
	if (loaded.trade.status === TradeStatus.Pending) return NO_CANDLES;
	const plan = await planChart(loaded, Date.now());
	if (!plan) return answerWithoutSource(loaded);
	const { request, connection, chart } = plan;
	const stored = await readStoredCandles(request);
	if (stored?.isFresh) return toAnswer(plan, stored);
	// Old candles are still true for their time, so they beat an empty chart.
	const orStored = (answer: CandleAnswer) =>
		stored?.candles.length ? toAnswer(plan, stored) : answer;
	if (
		chart.broker === Broker.Exness &&
		connection.status === BrokerConnectionStatus.KeyRejected
	)
		return orStored(keyAnswer(chart.broker));
	const slot = await takeCandleSlot(connection.id);
	if (!slot.isTaken) {
		const isResting = slot.waitMs > MAX_TURN_MS;
		if (isResting)
			console.warn(
				`Candle read skipped: ${chart.broker} connection ${connection.id} rests for ${Math.ceil(slot.waitMs / 1000)} s after a rate limit`,
			);
		return orStored({
			status: isResting ? CandleStatus.Failed : CandleStatus.Waiting,
		});
	}
	const claimedAt = await claimCandleRead(request);
	if (!claimedAt) return orStored({ status: CandleStatus.Waiting });
	return (
		(await readFromBroker(plan, claimedAt, stored)) ??
		orStored({ status: CandleStatus.Failed })
	);
}
