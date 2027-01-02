import { describe, expect, it } from "vitest";
import { Broker } from "@/lib/broker";
import { candleStory, placeOf } from "@/lib/candle-story";
import { ExecutionKind } from "@/lib/position";
import { type Trade, TradeSide, TradeStatus } from "@/lib/trade";
import {
	type Candle,
	CandlePrice,
	CandleSize,
	type TradeCandles,
} from "@/lib/trade-candles";
import { PriceLevelKind } from "@/lib/trade-story";

const MINUTE = CandleSize.OneMinute;
const candle = (minute: number): Candle => [minute * MINUTE, 1, 2, 0.5, 1.5];
const fill = (kind: ExecutionKind, minute: number, price: string) => ({
	kind,
	at: new Date(minute * MINUTE).toISOString(),
	price,
});

const trade = {
	side: TradeSide.Short,
	status: TradeStatus.Closed,
	entryPrice: "1.5",
	exitPrice: "1.2",
	initialStopPrice: "1.8",
} as Trade;
const chart: TradeCandles = {
	broker: Broker.Exness,
	size: MINUTE,
	price: CandlePrice.Ask,
	candles: [0, 1, 2, 6, 7].map(candle),
	fills: [
		fill(ExecutionKind.Entry, 1.25, "1.5"),
		fill(ExecutionKind.Exit, 2.5, "1.3"),
		fill(ExecutionKind.Exit, 7.5, "1.1"),
	],
	from: 0,
	to: 8 * MINUTE,
	readAt: 9 * MINUTE,
};

describe("placeOf", () => {
	const place = (minute: number) =>
		placeOf(chart.candles, MINUTE, minute * MINUTE);

	it("keeps the exact time in a candle", () => {
		expect(place(1)).toBe(0.5);
		expect(place(1.25)).toBe(0.75);
		expect(place(7.5)).toBe(4);
	});

	it("puts a time in a gap at the end of the candle before it", () => {
		expect(place(4)).toBe(2.5);
		expect(place(6)).toBe(2.5);
	});

	it("stays on the chart before the first and after the last candle", () => {
		expect(place(-5)).toBe(-0.5);
		expect(place(Number.POSITIVE_INFINITY)).toBe(4.5);
	});
});

describe("candleStory", () => {
	it("covers the time from the first entry to the last exit", () => {
		const story = candleStory(trade, chart);
		expect(story.entryAt).toBe(1.25 * MINUTE);
		expect(story.exitAt).toBe(7.5 * MINUTE);
		expect(story.moments).toHaveLength(3);
		expect(story.levels.map(({ price }) => price)).toEqual([1.8, 1.5, 1.2]);
	});

	it("has no end for an open trade with a partial exit, and adds the last price", () => {
		const story = candleStory({ ...trade, status: TradeStatus.Open }, chart, {
			price: "1.4",
			readAt: new Date(8 * MINUTE).toISOString(),
		});
		expect(story.exitAt).toBeNull();
		expect(story.moments.at(-1)).toMatchObject({
			kind: PriceLevelKind.Now,
			price: 1.4,
		});
		expect(story.levels.map(({ price }) => price)).toEqual([1.8, 1.5, 1.4]);
	});
});
