import { roundCents } from "./currency";
import { groupBy } from "./group-by";
import { PlanAdherence } from "./playbook-check";
import { type Counted, TradeOutcome } from "./trade-outcome";
import type { TradeTag } from "./trade-tag";

export type GroupSummary = {
	count: number;
	wins: number;
	losses: number;
	breakeven: number;
	totalPnl: number;
	avgPnl: number;
	winRate: number | null;
	/** The win rate at which these trades make nothing. Null without a win or without a loss. */
	neededWinRate: number | null;
};

/** A breakeven trade is neither a win nor a loss, so it is out of both sides of the ratio. */
export function winRateOf(wins: number, losses: number): number | null {
	const decided = wins + losses;
	return decided > 0 ? (wins / decided) * 100 : null;
}

const sumOf = (trades: Counted[]) =>
	trades.reduce((total, { netPnl }) => total + netPnl, 0);

/** The results of the winning and of the losing trades. Every count of wins and losses starts here. */
export const splitByOutcome = <T extends Counted>(trades: T[]) => ({
	wins: trades.filter(({ outcome }) => outcome === TradeOutcome.Win),
	losses: trades.filter(({ outcome }) => outcome === TradeOutcome.Loss),
});

const averageOf = (trades: Counted[]) =>
	trades.length ? sumOf(trades) / trades.length : null;

/** The average winning and the average losing result, each with its sign. Null for a side without trades. */
export function averageSides(trades: Counted[]) {
	const { wins, losses } = splitByOutcome(trades);
	return { avgWin: averageOf(wins), avgLoss: averageOf(losses) };
}

/** Average loss ÷ (average win + average loss), as a percent. */
function neededWinRateOf(trades: Counted[]) {
	const { avgWin, avgLoss } = averageSides(trades);
	if (avgWin === null || avgLoss === null) return null;
	return (-avgLoss / (avgWin - avgLoss)) * 100;
}

export function summarizeGroup(trades: Counted[]): GroupSummary {
	const { wins, losses } = splitByOutcome(trades);
	const totalPnl = roundCents(sumOf(trades));
	return {
		count: trades.length,
		wins: wins.length,
		losses: losses.length,
		breakeven: trades.length - wins.length - losses.length,
		totalPnl,
		avgPnl: trades.length ? roundCents(totalPnl / trades.length) : 0,
		winRate: winRateOf(wins.length, losses.length),
		neededWinRate: neededWinRateOf(trades),
	};
}

export const summarizeGroups = <T extends Counted, K>(
	trades: T[],
	keyOf: (trade: T) => K,
): Map<K, GroupSummary> =>
	new Map(
		Array.from(groupBy(trades, keyOf), ([key, group]) => [
			key,
			summarizeGroup(group),
		]),
	);

/** A trade with several tags is in each of their groups, so the groups can add up to more than the scope. */
export function summarizeTagGroups(
	trades: (Counted & { id: number })[],
	tagsByTrade: Map<number, TradeTag[]>,
) {
	const tagged = trades.flatMap((trade) =>
		(tagsByTrade.get(trade.id) ?? []).map((tag) => ({ ...trade, tag })),
	);
	const names = new Map(tagged.map(({ tag }) => [tag.id, tag.name]));
	return Array.from(
		summarizeGroups(tagged, ({ tag }) => tag.id),
		([id, summary]) => ({
			key: String(id),
			name: names.get(id) ?? "",
			...summary,
		}),
	);
}

/** Each trade is in one bucket. With no checked trade, the groups would only repeat the scope, so there is none. */
export function summarizeCheckGroups<B extends string>(
	trades: (Counted & { id: number })[],
	bucketOf: Map<number, B>,
	labels: Record<B, string>,
	unchecked: B,
) {
	const groups = summarizeGroups(
		trades,
		(trade) => bucketOf.get(trade.id) ?? unchecked,
	);
	if (!Array.from(groups.keys()).some((key) => key !== unchecked)) return [];
	return (Object.entries(labels) as [B, string][]).flatMap(([key, name]) => {
		const summary = groups.get(key);
		return summary ? [{ key, name, ...summary }] : [];
	});
}

export const countTagged = (
	trades: { id: number }[],
	tagsByTrade: Map<number, TradeTag[]>,
) => trades.filter((trade) => tagsByTrade.get(trade.id)?.length).length;

export const countChecked = <B extends string>(
	trades: { id: number }[],
	bucketOf: Map<number, B>,
	unchecked: B,
) =>
	trades.filter((trade) => (bucketOf.get(trade.id) ?? unchecked) !== unchecked)
		.length;

export function summarizeAdherence(
	rows: (Counted & { adherence: PlanAdherence })[],
) {
	const summarize = (adherence?: PlanAdherence) =>
		summarizeGroup(
			rows.filter((row) => !adherence || row.adherence === adherence),
		);
	return {
		all: summarize(),
		[PlanAdherence.Followed]: summarize(PlanAdherence.Followed),
		[PlanAdherence.Broken]: summarize(PlanAdherence.Broken),
		[PlanAdherence.Unchecked]: summarize(PlanAdherence.Unchecked),
	};
}
