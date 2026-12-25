import { Broker } from "./broker";
import { formatInstrumentPrice } from "./instrument-price";
import { ExecutionKind } from "./position";
import { type Trade, TradeSide, TradeStatus } from "./trade";
import {
	type Candle,
	candleSourceText,
	coversTime,
	type TradeCandles,
} from "./trade-candles";
import { heldText, knownPrices, planDistances } from "./trade-story";
import { axisTimeText } from "./trade-time";

type PlanTrade = Pick<
	Trade,
	| "symbol"
	| "side"
	| "status"
	| "entryPrice"
	| "exitPrice"
	| "targetPrice"
	| "initialTargetPrice"
	| "initialStopPrice"
	| "managementStopPrice"
>;

export type Gap = { from: number; to: number };

export type CandleFacts = {
	/** The best and the worst closing price while the trade was open. Null when the candles do not settle it. */
	best: number | null;
	worst: number | null;
	/** `isExact` is false when the candles only prove a minimum. */
	kept: { percent: number; isExact: boolean } | null;
	wasNeverInProfit: boolean;
	/** The longest time that the price can have needed to reach the target after the last exit. */
	targetWithinMs: number | null;
	/** Times without candles, the longest first. */
	gaps: Gap[];
};

/** A minimum that is far from the maximum says nothing. */
const MAX_KEPT_DOUBT = 10;

export function findGaps({
	candles,
	size,
}: Pick<TradeCandles, "candles" | "size">): Gap[] {
	return candles
		.slice(1)
		.map(([to], index) => ({ from: candles[index][0] + size, to }))
		.filter(({ from, to }) => to > from)
		.sort((a, b) => b.to - b.from - (a.to - a.from));
}

/**
 * The candles as the trade saw them. All scores count in the direction of the trade,
 * so a higher score is better for a long and for a short.
 */
function readWindow(trade: PlanTrade, chart: TradeCandles) {
	const { candles, size, fills } = chart;
	const direction = trade.side === TradeSide.Long ? 1 : -1;
	const scored = candles.map(([start, , high, low]) => ({
		start,
		end: start + size,
		best: direction * (direction > 0 ? high : low),
		worst: direction * (direction > 0 ? low : high),
	}));
	const times = (kind: ExecutionKind) =>
		fills.flatMap((fill) => (fill.kind === kind ? [Date.parse(fill.at)] : []));
	const isOpen = trade.status === TradeStatus.Open;
	const entries = times(ExecutionKind.Entry);
	const start = Math.min(...entries);
	const end = isOpen
		? chart.readAt
		: Math.max(...times(ExecutionKind.Exit), start);
	return {
		direction,
		scored,
		start,
		end,
		lastEntry: Math.max(...entries),
		exits: fills
			.filter((fill) => fill.kind === ExecutionKind.Exit)
			.map((fill) => direction * Number(fill.price)),
		lastExit: Math.min(
			...fills
				.filter(
					(fill) =>
						fill.kind === ExecutionKind.Exit && Date.parse(fill.at) === end,
				)
				.map((fill) => direction * Number(fill.price)),
		),
		during: scored.filter((one) => one.end > start && one.start <= end),
		// The first and the last candle also hold prices from outside the trade. A time on the
		// edge of a candle can have lost its seconds, so that candle is not inside either.
		inside: scored.filter(
			(one) => one.start > start && (isOpen || one.end <= end),
		),
	};
}

type Window = ReturnType<typeof readWindow>;

/** A fill can differ from its candle by at most the height of that candle. */
function isExitInCandle(candle: Candle, price: number) {
	const [, , high, low] = candle;
	const height = high - low;
	return price <= high + height && price >= low - height;
}

/** An average lies between its fills. Outside them, the trader edited the price in the journal. */
function isAverageOf(
	price: number | undefined,
	fills: TradeCandles["fills"],
	kind: ExecutionKind,
) {
	const prices = fills.flatMap((fill) =>
		fill.kind === kind ? [Number(fill.price)] : [],
	);
	if (price === undefined || !prices.length) return true;
	const rounding = price * 1e-6;
	return (
		price >= Math.min(...prices) - rounding &&
		price <= Math.max(...prices) + rounding
	);
}

/** False when the candles do not agree with the fills, so nothing may be said about the trade. */
function canTrust(trade: PlanTrade, chart: TradeCandles, gaps: Gap[]) {
	const { candles, size, fills, broker } = chart;
	const kinds = new Set(fills.map((fill) => fill.kind));
	const isClosed = trade.status === TradeStatus.Closed;
	if (!kinds.has(ExecutionKind.Entry)) return false;
	if (isClosed && !kinds.has(ExecutionKind.Exit)) return false;
	// The Binance futures market never closes, so a gap there is missing data.
	if (broker === Broker.Binance && gaps.length > 0) return false;
	const { entry, exit } = knownPrices(trade);
	if (!isAverageOf(entry?.price, fills, ExecutionKind.Entry)) return false;
	if (!isAverageOf(exit?.price, fills, ExecutionKind.Exit)) return false;
	return fills.every((fill) => {
		const candle = candles.find((one) =>
			coversTime(one, size, Date.parse(fill.at)),
		);
		if (!candle) return false;
		return (
			fill.kind === ExecutionKind.Entry ||
			isExitInCandle(candle, Number(fill.price))
		);
	});
}

/** `proven` was certainly reached while the trade was open. `possible` was reached around it. */
function extremes({ during, inside, exits }: Window) {
	return {
		best: {
			proven: Math.max(...inside.map((one) => one.best), ...exits),
			possible: Math.max(...during.map((one) => one.best), ...exits),
		},
		worst: {
			proven: Math.min(...inside.map((one) => one.worst), ...exits),
			possible: Math.min(...during.map((one) => one.worst), ...exits),
		},
	};
}

function keptOfMove(
	trade: PlanTrade,
	window: Window,
	best: { proven: number; possible: number },
) {
	const { move } = planDistances(trade);
	const { entry } = knownPrices(trade);
	if (!entry || move === null || move <= 0) return null;
	// The average entry did not exist yet when the price was at its best.
	const before = window.during.filter((one) => one.start < window.lastEntry);
	const after = window.inside.filter((one) => one.start > window.lastEntry);
	const bestAfter = Math.max(...after.map((one) => one.best), ...window.exits);
	if (
		window.lastEntry > window.start &&
		before.some((one) => one.best > bestAfter)
	)
		return null;
	const from = window.direction * entry.price;
	const atLeast = percentOf(move, best.possible - from);
	const atMost = percentOf(move, best.proven - from);
	if (atMost > 100 || atMost - atLeast > MAX_KEPT_DOUBT) return null;
	return { percent: atLeast, isExact: atLeast === atMost };
}

/** Prices are binary floats, so a whole move must not round down to 99. */
const percentOf = (part: number, whole: number) =>
	Math.floor((part / whole) * 100 + 1e-6);

/** Null also when the stop was reached before the target: staying in would not have reached it. */
function targetAfterExit(trade: PlanTrade, window: Window) {
	const { target, stop, movedStop } = knownPrices(trade);
	const { toTarget } = planDistances(trade);
	if (!target || !toTarget) return null;
	const { direction, end } = window;
	const goal = direction * target.price;
	const isReached = (score: number) => score >= goal;
	if (window.exits.some(isReached)) return null;
	if (window.inside.some((one) => isReached(one.best))) return null;
	const stops = [stop, movedStop].flatMap((level) =>
		level ? [direction * level.price] : [],
	);
	// A stop often fills at a worse price than its own. The trader did not leave early then.
	if (stops.some((level) => window.lastExit <= level)) return null;
	for (const one of window.scored) {
		if (one.end <= end) continue;
		if (stops.some((level) => one.worst <= level)) return null;
		if (one.start > end && isReached(one.best)) return one.end - end;
	}
	return null;
}

/** What the candles prove about one trade. docs/metrics.md, "Candles around a trade", defines each fact. */
export function candleFacts(
	trade: PlanTrade,
	chart: TradeCandles,
): CandleFacts {
	const gaps = findGaps(chart);
	const nothing: CandleFacts = {
		best: null,
		worst: null,
		kept: null,
		wasNeverInProfit: false,
		targetWithinMs: null,
		gaps,
	};
	const { entry } = knownPrices(trade);
	if (!entry || !canTrust(trade, chart, gaps)) return nothing;
	const window = readWindow(trade, chart);
	const { best, worst } = extremes(window);
	const settled = ({
		proven,
		possible,
	}: {
		proven: number;
		possible: number;
	}) => (proven === possible ? window.direction * proven : null);
	const isClosed = trade.status === TradeStatus.Closed;
	return {
		best: settled(best),
		worst: settled(worst),
		kept: isClosed ? keptOfMove(trade, window, best) : null,
		wasNeverInProfit: best.possible <= window.direction * entry.price,
		targetWithinMs: isClosed ? targetAfterExit(trade, window) : null,
		gaps,
	};
}

const MINUTE_MS = 60_000;

function withinText(ms: number) {
	const minutes = Math.ceil(ms / MINUTE_MS) * MINUTE_MS;
	return heldText(new Date(0), new Date(minutes));
}

function keptText({ kept }: CandleFacts) {
	if (!kept) return null;
	if (kept.percent === 100)
		return "You kept the whole move of the time that the trade was open.";
	return `You kept ${kept.isExact ? "" : "at least "}${kept.percent}% of the best move while the trade was open.`;
}

const targetText = ({ targetWithinMs }: CandleFacts) =>
	targetWithinMs === null
		? null
		: `Price reached your target within ${withinText(targetWithinMs)} after you left.`;

/** The sentences under the chart. Empty when the candles prove nothing worth a sentence. */
export function candleSentences(trade: PlanTrade, facts: CandleFacts) {
	const isClosed = trade.status === TradeStatus.Closed;
	const neverText =
		facts.wasNeverInProfit && isClosed ? "It was never in profit." : null;
	return [keptText(facts), neverText, targetText(facts)].filter(
		(text) => text !== null,
	);
}

const MAX_LISTED_FILLS = 6;

function fillsText(
	trade: PlanTrade,
	chart: TradeCandles,
	kind: ExecutionKind,
	timeZone: string,
) {
	const fills = chart.fills.filter((fill) => fill.kind === kind);
	const listed = fills
		.slice(0, MAX_LISTED_FILLS)
		.map(
			(fill) =>
				`${formatInstrumentPrice(fill.price, trade.symbol)} on ${axisTimeText(new Date(fill.at), false, timeZone)}`,
		);
	const rest = fills.length - listed.length;
	return [...listed, ...(rest > 0 ? [`and ${rest} more`] : [])].join("; ");
}

function gapsText([longest, ...others]: Gap[], timeZone: string) {
	if (!longest) return null;
	const time = (at: number) => axisTimeText(new Date(at), false, timeZone);
	const more = others.length ? `, and ${others.length} shorter` : "";
	return `${time(longest.from)} to ${time(longest.to)}${more}`;
}

export type CandleRow = { label: string; value: string };

/** The chart in words, with the same facts. */
export function candleRows(
	trade: PlanTrade,
	chart: TradeCandles,
	facts: CandleFacts,
	timeZone: string,
): CandleRow[] {
	const price = (value: string | number | null | undefined) =>
		value === null || value === undefined
			? null
			: formatInstrumentPrice(value, trade.symbol);
	const time = (at: number) => axisTimeText(new Date(at), false, timeZone);
	const { stop, movedStop, target } = knownPrices(trade);
	const soFar =
		trade.status === TradeStatus.Open ? ` until ${time(chart.readAt)}` : "";
	const lows = chart.candles.map((candle) => candle[3]);
	const highs = chart.candles.map((candle) => candle[2]);
	const rows: [string, string | null][] = [
		["Source", candleSourceText(chart)],
		["Time shown", `${time(chart.from)} to ${time(chart.to)}`],
		[
			"Price in that time",
			`${price(Math.min(...lows))} to ${price(Math.max(...highs))}`,
		],
		["No prices", gapsText(facts.gaps, timeZone)],
		["Entry", fillsText(trade, chart, ExecutionKind.Entry, timeZone)],
		["Exit", fillsText(trade, chart, ExecutionKind.Exit, timeZone) || null],
		["Stop", price(stop?.text)],
		["Moved stop", price(movedStop?.text)],
		["Target", price(target?.text)],
		[`Best price while in${soFar}`, price(facts.best)],
		[`Worst price while in${soFar}`, price(facts.worst)],
		["In short", candleSentences(trade, facts).join(" ") || null],
	];
	return rows.flatMap(([label, value]) => (value ? [{ label, value }] : []));
}
