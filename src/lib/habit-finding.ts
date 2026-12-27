import { realizedAt } from "./analytics";
import { roundCents } from "./currency";
import {
	type InsightGroup,
	type InsightTrade,
	summarizeInsight,
} from "./insight-groups";
import { FINDING_MIN_TRADES } from "./insights";

/**
 * How many times its chance spread a difference must be. Home picks the worst of
 * many groups, so this is stricter than a test of one group. See docs/metrics.md.
 */
const CLEAR_SPREADS = 2.5;

export type HabitRow = InsightGroup & {
	/** The average of the other trades in the scope. Null when the group is not a finding. */
	othersAvg: number | null;
};

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const mean = (values: number[]) => sum(values) / values.length;

/** Lost money, and did worse than the others by more than chance usually does. */
function isClear(group: number[], others: number[]) {
	if (sum(group) >= 0) return false;
	const all = [...group, ...others];
	const center = mean(all);
	const variance =
		sum(all.map((value) => (value - center) ** 2)) / (all.length - 1);
	const chance = Math.sqrt(variance * (1 / group.length + 1 / others.length));
	return mean(others) - mean(group) > CLEAR_SPREADS * chance;
}

function without(values: number[], value: number) {
	const place = values.indexOf(value);
	return values.filter((_, index) => index !== place);
}

type Result = { netPnl: number; isInGroup: boolean };

function split(results: Result[]) {
	const pnls = (isInGroup: boolean) =>
		results
			.filter((result) => result.isInGroup === isInGroup)
			.map((result) => result.netPnl);
	return { group: pnls(true), others: pnls(false) };
}

/** False when a side has no trade, because then the half cannot confirm the habit. */
function isWorse(results: Result[]) {
	const { group, others } = split(results);
	return group.length > 0 && others.length > 0 && mean(group) < mean(others);
}

/** `results` are in the order of the close. */
function standsOut(results: Result[]) {
	const { group, others } = split(results);
	if (group.length < FINDING_MIN_TRADES || others.length < FINDING_MIN_TRADES)
		return false;
	const middle = Math.ceil(results.length / 2);
	return (
		isClear(group, others) &&
		isClear(without(group, Math.min(...group)), others) &&
		isClear(group, without(others, Math.max(...others))) &&
		isWorse(results.slice(0, middle)) &&
		isWorse(results.slice(middle))
	);
}

/** Compares groups of trades with the other trades of the same scope. */
export function habitRows<T extends InsightTrade>(scope: T[]) {
	const inOrder = [...scope].sort(
		(a, b) => realizedAt(a).getTime() - realizedAt(b).getTime() || a.id - b.id,
	);
	return (
		key: string,
		name: string,
		isInGroup: (trade: T) => boolean,
	): HabitRow => {
		const results = inOrder.map((trade) => ({
			netPnl: trade.netPnl,
			isInGroup: isInGroup(trade),
		}));
		return {
			...summarizeInsight(key, name, inOrder.filter(isInGroup)),
			othersAvg: standsOut(results)
				? roundCents(mean(split(results).others))
				: null,
		};
	};
}

/** Home, Habits and "What if you had skipped" all ask this. Only a finding gets something to do. */
export const isFinding = <T extends { othersAvg?: number | null }>(
	row: T,
): row is T & { othersAvg: number } => typeof row.othersAvg === "number";
