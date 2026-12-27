import { describe, expect, it } from "vitest";
import { Broker } from "@/lib/broker";
import { candleFacts, candleRows, candleSentences } from "@/lib/candle-facts";
import { ExecutionKind } from "@/lib/position";
import { type Trade, TradeSide, TradeStatus } from "@/lib/trade";
import {
	agreesWithFills,
	type Candle,
	CandlePrice,
	CandleSize,
	candleRange,
	type TradeCandles,
} from "@/lib/trade-candles";
import { deviceClock } from "@/lib/trading-day";

const ZONE = deviceClock().timeZone;

const MINUTE = CandleSize.OneMinute;
const T0 = new Date(2026, 8, 1, 8, 0).getTime();
const at = (minute: number) => T0 + minute * MINUTE;
const iso = (minute: number) => new Date(at(minute)).toISOString();

/** Candles of one minute from low and high. The first one starts at `first`. */
const candles = (first: number, ranges: [low: number, high: number][]) =>
	ranges.map(
		([low, high], index): Candle => [at(first + index), low, high, low, high],
	);
const entry = (minute: number, price: number) => ({
	kind: ExecutionKind.Entry,
	at: iso(minute),
	price: String(price),
});
const exit = (minute: number, price: number) => ({
	kind: ExecutionKind.Exit,
	at: iso(minute),
	price: String(price),
});

const long: Trade = {
	id: 1,
	symbol: "EURUSD",
	side: TradeSide.Long,
	status: TradeStatus.Closed,
	entryDate: new Date(at(0)),
	exitDate: new Date(at(3)),
	entryPrice: "100",
	exitPrice: "106",
	quantity: "1",
	netPnl: "6",
	returnPercent: "6",
	initialStopPrice: "90",
	targetPrice: "110",
};
const short: Trade = {
	...long,
	side: TradeSide.Short,
	exitPrice: "94",
	initialStopPrice: "110",
	targetPrice: "90",
};
const chartOf = (
	list: Candle[],
	fills = [entry(0, 100), exit(3, 106)],
	rest: Partial<TradeCandles> = {},
): TradeCandles => ({
	broker: Broker.Exness,
	size: MINUTE,
	price: CandlePrice.Bid,
	candles: list,
	fills,
	from: at(-1),
	to: at(8),
	readAt: at(60),
	...rest,
});
const factsOf = (
	trade: Trade,
	list: Candle[],
	fills?: TradeCandles["fills"],
	rest?: Partial<TradeCandles>,
) => candleFacts(trade, chartOf(list, fills, rest));
/** Mirrors prices around 100, so a long test case is also a short one. */
const mirrored = (list: Candle[]) =>
	list.map(
		([start, open, high, low, close]): Candle => [
			start,
			200 - open,
			200 - low,
			200 - high,
			200 - close,
		],
	);

// The entry candle, two candles inside, the exit candle, then two after the exit.
const STEADY = candles(0, [
	[99, 101],
	[100, 104],
	[102, 108],
	[105, 107],
	[104, 106],
	[103, 105],
]);

describe("the size of a candle", () => {
	it.each([
		[0, CandleSize.OneMinute],
		[48, CandleSize.OneMinute],
		[49, CandleSize.ThreeMinutes],
		[132, CandleSize.ThreeMinutes],
		[60 * 24, CandleSize.ThirtyMinutes],
		[60 * 24 * 60, CandleSize.OneWeek],
	])("fits a trade of %i minutes", (minutes, size) => {
		expect(candleRange(T0, at(minutes))?.size).toBe(size);
	});

	it("limits the candles of each chart", () => {
		for (let minutes = 1; minutes < 60 * 24 * 7 * 160; minutes *= 1.7) {
			const range = candleRange(T0, at(minutes));
			if (!range) throw new Error("No range");
			const count = (range.to - range.from) / range.size;
			expect(count).toBeLessThanOrEqual(202);
			expect(range.from).toBeLessThan(T0);
			expect(range.to).toBeGreaterThan(at(minutes));
		}
		expect(candleRange(T0, at(60 * 24 * 7 * 161))).toBeNull();
	});

	it("uses the smallest candles that the broker still has", () => {
		const hasFiveMinutes = (size: CandleSize) => size >= CandleSize.FiveMinutes;
		expect(candleRange(T0, at(10), hasFiveMinutes)?.size).toBe(
			CandleSize.FiveMinutes,
		);
	});

	it.each([
		["in the candle", 101, 0, true],
		["outside by less than the height", 103.5, 0, true],
		["far away", 110, 0, false],
		["at a time without candles", 101, 10, false],
	])("agrees with a fill %s: %s", (_name, price, minutes, isSame) => {
		const candles: Candle[] = [[T0, 100, 102, 100, 101]];
		const fill = {
			kind: ExecutionKind.Entry,
			at: new Date(at(Number(minutes))).toISOString(),
			price: String(price),
		};
		expect(
			agreesWithFills({ candles, size: CandleSize.OneMinute, fills: [fill] }),
		).toBe(isSame);
	});
});

describe("the best and the worst price", () => {
	it("come from the candles inside the trade of a long and a short", () => {
		expect(factsOf(long, STEADY)).toMatchObject({ best: 108, worst: null });
		expect(
			factsOf(short, mirrored(STEADY), [entry(0, 100), exit(3, 94)]),
		).toMatchObject({ best: 92, worst: null });
	});

	it("are not told when a candle at the edge went further", () => {
		const list = candles(0, [
			[95, 109],
			[100, 104],
			[102, 108],
			[105, 107],
		]);
		expect(factsOf(long, list)).toMatchObject({ best: null, worst: null });
	});

	it("are told when the edges stay inside", () => {
		const list = candles(0, [
			[100, 101],
			[98, 104],
			[102, 108],
			[105, 107],
		]);
		expect(factsOf(long, list)).toMatchObject({ best: 108, worst: 98 });
	});

	it("count every candle since the entry of an open trade", () => {
		const open = { ...long, status: TradeStatus.Open, exitPrice: null };
		const list = candles(0, [
			[100, 101],
			[98, 104],
			[102, 108],
		]);
		const facts = factsOf(open, list, [entry(0.5, 100)], { readAt: at(2.5) });
		expect(facts).toMatchObject({ best: 108, worst: 98, kept: null });
		expect(facts.targetWithinMs).toBeNull();
	});
});

describe("how much of the move was kept", () => {
	const kept = (trade: Trade, list: Candle[], fills?: TradeCandles["fills"]) =>
		candleSentences(trade, factsOf(trade, list, fills)).join(" ");

	it("is exact when the best price is certain, for a long and a short", () => {
		expect(kept(long, STEADY)).toBe(
			"You kept 75% of the best move while the trade was open.",
		);
		expect(kept(short, mirrored(STEADY), [entry(0, 100), exit(3, 94)])).toBe(
			"You kept 75% of the best move while the trade was open.",
		);
	});

	it("is a minimum when the exit candle went a little further", () => {
		const list = candles(0, [
			[99, 101],
			[100, 104],
			[102, 105],
			[105, 106.4],
		]);
		expect(kept(long, list)).toBe(
			"You kept at least 93% of the best move while the trade was open.",
		);
	});

	it("is not told when the candles leave too much open", () => {
		const list = candles(0, [
			[99, 101],
			[100, 104],
			[102, 105],
			[105, 109],
		]);
		expect(kept(long, list)).toBe("");
	});

	it("is the whole move at the best price", () => {
		const list = candles(0, [
			[99, 101],
			[100, 104],
			[102, 105],
			[104, 106],
		]);
		expect(kept(long, list)).toBe(
			"You kept the whole move of the time that the trade was open.",
		);
	});

	it("is not told for a trade inside one candle", () => {
		const fills = [entry(0.2, 100), exit(0.8, 106)];
		const facts = factsOf(long, candles(0, [[95, 110]]), fills);
		expect(facts).toMatchObject({ best: null, worst: null, kept: null });
	});

	it("uses the average exit and the best price until the last exit", () => {
		const fills = [entry(0, 100), exit(1, 104), exit(3, 107)];
		const trade = { ...long, exitPrice: "105.5" };
		// (105.5 - 100) / (108 - 100)
		expect(kept(trade, STEADY, fills)).toBe(
			"You kept 68% of the best move while the trade was open.",
		);
	});

	it("uses the average entry when the best price came after the last entry", () => {
		const fills = [entry(0, 99), entry(1, 101), exit(3, 106)];
		expect(kept(long, STEADY, fills)).toBe(
			"You kept 75% of the best move while the trade was open.",
		);
	});

	it("is not told when the best price came before the last entry", () => {
		const list = candles(0, [
			[99, 101],
			[100, 112],
			[96, 104],
			[105, 107],
		]);
		const fills = [entry(0, 104), entry(2, 96), exit(3, 106)];
		expect(kept(long, list, fills)).toBe("");
	});

	it("is not told for a loss, which can say that it was never in profit", () => {
		const lost = { ...long, exitPrice: "94" };
		const fills = [entry(0, 100), exit(3, 94)];
		const down = candles(0, [
			[98, 100],
			[96, 99],
			[95, 97],
			[94, 96],
		]);
		expect(kept(lost, down, fills)).toBe("It was never in profit.");
		const up = [...down];
		up[1] = [at(1), 96, 101, 96, 99];
		expect(kept(lost, up, fills)).toBe("");
	});
});

describe("the target after the exit", () => {
	const withLater = (ranges: [number, number][]) => [
		...STEADY.slice(0, 4),
		...candles(4, ranges),
	];
	const within = (
		trade: Trade,
		list: Candle[],
		fills?: TradeCandles["fills"],
	) => factsOf(trade, list, fills).targetWithinMs;
	const toTarget = withLater([
		[105, 107],
		[106, 111],
	]);

	it("says the longest time that it took, for a long and a short", () => {
		expect(within(long, toTarget)).toBe(3 * MINUTE);
		expect(
			within(short, mirrored(toTarget), [entry(0, 100), exit(3, 94)]),
		).toBe(3 * MINUTE);
		expect(candleSentences(long, factsOf(long, toTarget)).at(-1)).toBe(
			"Price reached your target within 3 min after you left.",
		);
	});

	it("is null when the price did not reach it", () => {
		expect(within(long, STEADY)).toBeNull();
	});

	it("does not count the exit candle, which also holds prices from before the exit", () => {
		const list = [...STEADY];
		list[3] = [at(3), 105, 110, 105, 106];
		expect(within(long, list, [entry(0, 100), exit(3.5, 106)])).toBeNull();
	});

	it("is null when the stop came first, or in the same candle", () => {
		expect(
			within(
				long,
				withLater([
					[89, 107],
					[106, 111],
				]),
			),
		).toBeNull();
		expect(within(long, withLater([[89, 111]]))).toBeNull();
	});

	it("is null when the moved stop came first", () => {
		const moved = { ...long, managementStopPrice: "105" };
		expect(
			within(
				moved,
				withLater([
					[104.5, 107],
					[106, 111],
				]),
			),
		).toBeNull();
	});

	it("is null when the trade left at a stop, also at a worse price", () => {
		const later = withLater([
			[100, 101],
			[104, 111],
		]);
		for (const price of [99, 98.95]) {
			const stopped = {
				...long,
				exitPrice: String(price),
				managementStopPrice: "99",
			};
			const list = later.map(
				([start, open, high, low, close]): Candle =>
					start < at(4)
						? [start, open, high, 98.9, close]
						: [start, open, high, low, close],
			);
			const fills = [entry(0, 100), exit(3, price)];
			expect(within(stopped, list, fills)).toBeNull();
			expect(
				within(
					{
						...short,
						exitPrice: String(200 - price),
						managementStopPrice: "101",
					},
					mirrored(list),
					[entry(0, 100), exit(3, 200 - price)],
				),
			).toBeNull();
			expect(
				within({ ...stopped, managementStopPrice: null }, list, fills),
			).not.toBeNull();
		}
	});

	it("is null when a part of the trade left at the target", () => {
		const list = [...toTarget];
		list[2] = [at(2), 105, 111, 105, 107];
		const fills = [entry(0, 100), exit(2, 110), exit(3, 105)];
		expect(within({ ...long, exitPrice: "107.5" }, list, fills)).toBeNull();
	});

	it("starts at the last of several exits", () => {
		const fills = [entry(0, 100), exit(1, 104), exit(3, 106)];
		expect(within({ ...long, exitPrice: "105" }, toTarget, fills)).toBe(
			3 * MINUTE,
		);
	});
});

describe("what the candles cannot prove", () => {
	it("says nothing when a fill has no candle", () => {
		const facts = factsOf(long, STEADY.slice(1));
		expect(facts).toMatchObject({ best: null, kept: null });
	});

	it("says nothing when the journal has another average than the fills", () => {
		expect(candleSentences(long, factsOf(long, STEADY))).not.toEqual([]);
		for (const change of [{ entryPrice: "101" }, { exitPrice: "105" }]) {
			const edited = { ...long, ...change };
			expect(candleSentences(edited, factsOf(edited, STEADY))).toEqual([]);
		}
	});

	it("says nothing when the exit is far outside its candle", () => {
		const facts = factsOf({ ...long, exitPrice: "120" }, STEADY, [
			entry(0, 100),
			exit(3, 120),
		]);
		expect(facts).toMatchObject({ best: null, kept: null });
	});

	it("allows an entry outside its candle by the spread", () => {
		const facts = factsOf({ ...long, entryPrice: "101.5" }, STEADY, [
			entry(0, 101.5),
			exit(3, 106),
		]);
		expect(facts.kept).toEqual({ percent: 69, isExact: true });
	});

	it("names a gap, and keeps the facts of a market that can close", () => {
		const list = [
			...STEADY.slice(0, 2),
			...candles(60, [
				[102, 108],
				[105, 107],
			]),
		];
		const fills = [entry(0, 100), exit(61, 106)];
		const facts = factsOf(long, list, fills);
		expect(facts.gaps).toEqual([{ from: at(2), to: at(60) }]);
		expect(facts.kept).toEqual({ percent: 75, isExact: true });
		const rows = candleRows(long, chartOf(list, fills), facts, ZONE);
		expect(rows.find((row) => row.label === "No prices")?.value).toBe(
			"Sep 1, 08:02 to Sep 1, 09:00",
		);
		// Binance futures never close, so there the gap is missing data.
		expect(
			factsOf(long, list, fills, { broker: Broker.Binance }).kept,
		).toBeNull();
	});
});

it("tells the same facts in words", () => {
	const chart = chartOf(STEADY);
	expect(candleRows(long, chart, candleFacts(long, chart), ZONE)).toEqual([
		{ label: "Source", value: "Exness, 1-minute candles, bid price" },
		{ label: "Time shown", value: "Sep 1, 07:59 to Sep 1, 08:08" },
		{ label: "Price in that time", value: "99.00000 USD to 108.00000 USD" },
		{ label: "Entry", value: "100.00000 USD on Sep 1, 08:00" },
		{ label: "Exit", value: "106.00000 USD on Sep 1, 08:03" },
		{ label: "Stop", value: "90.00000 USD" },
		{ label: "Target", value: "110.00000 USD" },
		{ label: "Best price while in", value: "108.00000 USD" },
		{
			label: "In short",
			value: "You kept 75% of the best move while the trade was open.",
		},
	]);
});
