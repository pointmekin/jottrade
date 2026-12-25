import { BROKER_INFO, type Broker } from "./broker";
import type { ExecutionKind } from "./position";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** The candle sizes that Exness and Binance both have, in milliseconds. */
export const CandleSize = {
	OneMinute: MINUTE_MS,
	ThreeMinutes: 3 * MINUTE_MS,
	FiveMinutes: 5 * MINUTE_MS,
	FifteenMinutes: 15 * MINUTE_MS,
	ThirtyMinutes: 30 * MINUTE_MS,
	OneHour: HOUR_MS,
	TwoHours: 2 * HOUR_MS,
	FourHours: 4 * HOUR_MS,
	OneDay: DAY_MS,
	OneWeek: 7 * DAY_MS,
} as const;
export type CandleSize = (typeof CandleSize)[keyof typeof CandleSize];

export const CANDLE_SIZE_NAME: Record<CandleSize, string> = {
	[CandleSize.OneMinute]: "1-minute",
	[CandleSize.ThreeMinutes]: "3-minute",
	[CandleSize.FiveMinutes]: "5-minute",
	[CandleSize.FifteenMinutes]: "15-minute",
	[CandleSize.ThirtyMinutes]: "30-minute",
	[CandleSize.OneHour]: "1-hour",
	[CandleSize.TwoHours]: "2-hour",
	[CandleSize.FourHours]: "4-hour",
	[CandleSize.OneDay]: "1-day",
	[CandleSize.OneWeek]: "1-week",
};

/** Which price a candle holds. A long closes at the bid and a short at the ask. */
export const CandlePrice = {
	Bid: "bid",
	Ask: "ask",
	/** The price of the last deal in the market. */
	Last: "last",
} as const;
export type CandlePrice = (typeof CandlePrice)[keyof typeof CandlePrice];

/** The start in milliseconds, then open, high, low and close. */
export type Candle = [
	start: number,
	open: number,
	high: number,
	low: number,
	close: number,
];

export type CandleFill = { kind: ExecutionKind; at: string; price: string };

export type TradeCandles = {
	broker: Broker;
	size: CandleSize;
	price: CandlePrice;
	candles: Candle[];
	fills: CandleFill[];
	/** The time that the chart covers. It ends at `readAt` while the rest is still to come. */
	from: number;
	to: number;
	readAt: number;
};

export const CandleStatus = {
	Ready: "ready",
	/** This trade has no candles. */
	None: "none",
	/** Another visit or a sync uses the source. Ask again soon. */
	Waiting: "waiting",
	Failed: "failed",
} as const;
export type CandleStatus = (typeof CandleStatus)[keyof typeof CandleStatus];

/** What the trader can do to get candles. */
export const CandleFix = {
	Reconnect: "reconnect",
	NewKey: "new-key",
} as const;
export type CandleFix = (typeof CandleFix)[keyof typeof CandleFix];

export type CandleAnswer =
	| { status: typeof CandleStatus.Ready; chart: TradeCandles }
	| {
			status: typeof CandleStatus.None;
			/** Null when the trader can do nothing about it. */
			fix: { kind: CandleFix; broker: Broker } | null;
	  }
	| { status: typeof CandleStatus.Waiting }
	| { status: typeof CandleStatus.Failed };

const TRADE_CANDLES = 48;
const BEFORE_CANDLES = 16;
const AFTER_CANDLES = 24;
/** A longer trade than this many weeks has no chart, so one chart never has more than 202 candles. */
const MAX_TRADE_WEEKS = 160;

const firstCandle = (start: number, size: CandleSize) =>
	(Math.floor(start / size) - BEFORE_CANDLES) * size;

/**
 * The candle size and the time around a trade. `to` can be in the future. A broker keeps small
 * candles for a limited time, so an old trade gets the smallest size that is still there.
 * Null for a trade that is too long.
 */
export function candleRange(
	start: number,
	end: number,
	hasCandles: (size: CandleSize, from: number) => boolean = () => true,
) {
	const held = Math.max(0, end - start);
	const size =
		Object.values(CandleSize).find(
			(one) =>
				held / one <= TRADE_CANDLES && hasCandles(one, firstCandle(start, one)),
		) ?? CandleSize.OneWeek;
	if (held / size > MAX_TRADE_WEEKS) return null;
	return {
		size,
		from: firstCandle(start, size),
		to: (Math.floor(end / size) + 1 + AFTER_CANDLES) * size,
	};
}

/** "Exness, 1-minute candles, bid price" */
export const candleSourceText = ({
	broker,
	size,
	price,
}: Pick<TradeCandles, "broker" | "size" | "price">) =>
	`${BROKER_INFO[broker].name}, ${CANDLE_SIZE_NAME[size]} candles, ${price} price`;

export const coversTime = (
	[start]: Candle,
	size: number,
	time: number,
): boolean => start <= time && time < start + size;

/**
 * True when each fill lies in the prices around its time. The candles beside it count too, and
 * the price can be outside them by their height: the entry is on the other side of the spread,
 * and another account type has another spread.
 */
export const agreesWithFills = ({
	candles,
	size,
	fills,
}: Pick<TradeCandles, "candles" | "size" | "fills">) =>
	fills.every((fill) => {
		const at = Date.parse(fill.at);
		const near = candles.filter(
			([start]) => start > at - 2 * size && start <= at + size,
		);
		if (!near.length) return false;
		const high = Math.max(...near.map((one) => one[2]));
		const low = Math.min(...near.map((one) => one[3]));
		const slack = high - low;
		const price = Number(fill.price);
		return price <= high + slack && price >= low - slack;
	});
