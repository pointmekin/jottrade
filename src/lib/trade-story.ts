import { formatInstrumentPrice } from "./instrument-price";
import { resolveInstrumentSpec } from "./instruments";
import { type Trade, TradeSide, TradeStatus } from "./trade";
import { closedAtLevel } from "./trade-note";
import { calculatePlannedRewardRisk } from "./trade-risk";

export const PriceLevelKind = {
	Stop: "stop",
	MovedStop: "movedStop",
	Entry: "entry",
	Exit: "exit",
	Target: "target",
	Now: "now",
} as const;
export type PriceLevelKind =
	(typeof PriceLevelKind)[keyof typeof PriceLevelKind];

export type PriceLevel = {
	kinds: PriceLevelKind[];
	/** The stored text, so the digits stay as the broker wrote them. */
	text: string;
	price: number;
};

type PlanFields = Pick<
	Trade,
	| "side"
	| "status"
	| "entryPrice"
	| "exitPrice"
	| "targetPrice"
	| "initialTargetPrice"
	| "initialStopPrice"
	| "managementStopPrice"
	| "executionCount"
>;

function levelOf(value: string | null | undefined) {
	const price = Number(value);
	return value && Number.isFinite(price) && price > 0
		? { price, text: value }
		: null;
}

/** The prices that the journal knows. Nothing here is estimated. */
export function knownPrices(trade: PlanFields) {
	const initialStop = levelOf(trade.initialStopPrice);
	const lastStop = levelOf(trade.managementStopPrice);
	const stop = initialStop ?? lastStop;
	return {
		entry: levelOf(trade.entryPrice),
		exit: trade.status === TradeStatus.Closed ? levelOf(trade.exitPrice) : null,
		target: levelOf(trade.targetPrice) ?? levelOf(trade.initialTargetPrice),
		stop,
		movedStop: lastStop && lastStop.price !== stop?.price ? lastStop : null,
	};
}

/** The levels from high to low. Equal prices share one level, and one label. */
export function priceLevels(
	trade: PlanFields,
	now: string | null = null,
): PriceLevel[] {
	const prices = knownPrices(trade);
	const named = [
		[PriceLevelKind.Target, prices.target],
		[PriceLevelKind.Stop, prices.stop],
		[PriceLevelKind.MovedStop, prices.movedStop],
		[PriceLevelKind.Entry, prices.entry],
		[PriceLevelKind.Exit, prices.exit],
		[PriceLevelKind.Now, levelOf(now)],
	] as const;
	const levels = new Map<number, PriceLevel>();
	for (const [kind, level] of named) {
		if (!level) continue;
		const known = levels.get(level.price);
		if (known) known.kinds.push(kind);
		else levels.set(level.price, { ...level, kinds: [kind] });
	}
	return [...levels.values()].sort((a, b) => b.price - a.price);
}

/** One price alone has nothing to stand against. */
export const hasPriceLine = (trade: PlanFields, now: string | null = null) =>
	priceLevels(trade, now).length > 1;

const directionOf = (side: TradeSide) => (side === TradeSide.Long ? 1 : -1);

/** The distances in the direction of the trade. A stop or target on the wrong side is not a plan. */
export function planDistances(trade: PlanFields) {
	const { entry, exit, stop, target } = knownPrices(trade);
	const direction = directionOf(trade.side);
	const from = (level: { price: number } | null) =>
		entry && level ? (level.price - entry.price) * direction : null;
	const toTarget = from(target);
	const toStop = from(stop);
	return {
		move: from(exit),
		toTarget: toTarget !== null && toTarget > 0 ? toTarget : null,
		toStop: toStop !== null && toStop < 0 ? -toStop : null,
	};
}

/** Pips for a currency pair, and the price itself for the rest. */
function distanceText(symbol: string, move: number) {
	const { kind, pipSize } = resolveInstrumentSpec(symbol);
	const distance = Math.abs(move);
	if (kind === "FOREX" && pipSize) {
		const pips = distance / pipSize;
		// A part of a pip only matters for a small move.
		return `${Number(pips.toFixed(pips < 10 ? 1 : 0))} pips`;
	}
	// A price is a binary float, so the difference has noise in its last digits.
	return formatInstrumentPrice(Number(distance.toPrecision(12)), symbol);
}

/** How far the price went from the entry to the exit. A plus is the direction of the trade. */
export function moveText(trade: PlanFields & Pick<Trade, "symbol">) {
	const { move } = planDistances(trade);
	if (move === null) return null;
	const distance = distanceText(trade.symbol, move);
	if (move === 0) return distance;
	return `${move < 0 ? "-" : "+"}${distance}`;
}

function wayText(distance: number, whole: number, name: string) {
	if (distance > whole) return `past your ${name}`;
	const percent = Math.floor((distance / whole) * 100);
	return `${percent < 1 ? "less than 1" : percent}% of the way to your ${name}`;
}

/** One sentence on the exit against the plan, from the recorded prices only. */
export function exitSentence(
	trade: PlanFields & Pick<Trade, "notes">,
): string | null {
	const { entry, exit, stop, target, movedStop } = knownPrices(trade);
	const { move, toTarget, toStop } = planDistances(trade);
	if (!entry || !exit || move === null) return null;
	const lead =
		(trade.executionCount ?? 0) > 2 ? "On average, you closed" : "You closed";
	if (exit.price === target?.price) return `${lead} at your target.`;
	if (exit.price === movedStop?.price) return `${lead} at your moved stop.`;
	if (exit.price === stop?.price) return `${lead} at your stop.`;
	// An order can fill at another price than its own, so the prices alone do not tell.
	const level = closedAtLevel(trade.notes);
	if (level) return `Your ${level} closed this trade.`;
	if (move === 0) return `${lead} at your entry price.`;
	if (move > 0 && toTarget)
		return `${lead} ${wayText(move, toTarget, "target")}.`;
	if (move < 0 && toStop) return `${lead} ${wayText(-move, toStop, "stop")}.`;
	const percent = ((Math.abs(move) / entry.price) * 100).toFixed(2);
	return `Price moved ${percent}% ${move > 0 ? "your way" : "against you"}.`;
}

/** What the plan of an open or pending trade says. The journal knows only what is recorded. */
export function planSentence(trade: PlanFields & Trade): string {
	const { stop, target } = knownPrices(trade);
	if (!stop) return `No stop${target ? "" : " or target"} recorded.`;
	if (!target) return "No target recorded.";
	const reward = calculatePlannedRewardRisk(trade.initialRiskSnapshot);
	return reward === null ? "" : `Your target is worth ${reward.toFixed(1)}R.`;
}

export function rText(value: number) {
	const text = Math.abs(value).toFixed(1);
	if (Number(text) === 0) return "0.0R";
	return `${value < 0 ? "-" : "+"}${text}R`;
}

const MINUTE_MS = 60_000;

/** "42 min", "2 h 12 min" or "3 d 4 h". Null when the times cannot give a duration. */
export function heldText(
	from: Date | string,
	to: Date | string | null,
): string | null {
	if (!to) return null;
	const total = new Date(to).getTime() - new Date(from).getTime();
	if (!Number.isFinite(total) || total < 0) return null;
	const minutes = Math.floor(total / MINUTE_MS);
	if (minutes < 1) return "Under 1 min";
	const days = Math.floor(minutes / 1440);
	const hours = Math.floor((minutes % 1440) / 60);
	const rest = minutes % 60;
	if (days) return hours ? `${days} d ${hours} h` : `${days} d`;
	if (hours) return rest ? `${hours} h ${rest} min` : `${hours} h`;
	return `${rest} min`;
}

/** Moves labels apart by `gap` and keeps them inside `height`. Positions are from top to bottom. */
export function spreadLabels(positions: number[], gap: number, height: number) {
	const placed: number[] = [];
	for (const position of positions) {
		const previous = placed.at(-1);
		placed.push(
			previous === undefined ? position : Math.max(position, previous + gap),
		);
	}
	let limit = height;
	for (let index = placed.length - 1; index >= 0; index--) {
		placed[index] = Math.min(placed[index], limit);
		limit = placed[index] - gap;
	}
	return placed;
}
