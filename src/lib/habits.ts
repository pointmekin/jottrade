import {
	type InsightGroup,
	type InsightTrade,
	summarizeInsight,
} from "./insight-groups";
import {
	DAY_ORDER_GROUPS,
	HABIT_MIN_TRADES,
	HabitGroup,
	type HabitTrade,
} from "./insights";
import { NO_STRATEGY } from "./journal-search";
import { RuleOutcome } from "./risk-rule-evaluation";
import type { RuleSuggestion } from "./rule-suggestion";
import { mistakeLabel, mistakeOf } from "./trade";

const NO_STRATEGY_HABIT = "no-strategy";
const BROKE_RULE_HABIT = "broke-rule";
const MISTAKE_PREFIX = "mistake:";

const mistakeIn = (key: string) => key.slice(MISTAKE_PREFIX.length);

type JournalTrade = InsightTrade & {
	setupId: number | null;
	mistake: string | null;
};

/** The habits of one trade. It has one mistake at most, and can also have no strategy or a broken rule. */
export function habitsOf(
	trade: Pick<JournalTrade, "id" | "mistake" | "setupId">,
	{
		ruleCheck,
		usesStrategies,
	}: { ruleCheck: Map<number, RuleOutcome>; usesStrategies: boolean },
): string[] {
	const mistake = mistakeOf(trade.mistake);
	const habits: string[] = [];
	if (mistake) habits.push(MISTAKE_PREFIX + mistake);
	// Without any strategy in the period, "No strategy" would only repeat the whole result.
	if (usesStrategies && trade.setupId === null) habits.push(NO_STRATEGY_HABIT);
	if (ruleCheck.get(trade.id) === RuleOutcome.Violated)
		habits.push(BROKE_RULE_HABIT);
	return habits;
}

export function habitName(key: string) {
	if (key === NO_STRATEGY_HABIT) return "No strategy";
	if (key === BROKE_RULE_HABIT) return "Broke a rule";
	return mistakeLabel(mistakeIn(key));
}

/** The Trades filter with the same trades as the habit. */
export function habitSearch(key: string) {
	if (key === NO_STRATEGY_HABIT) return { setupId: NO_STRATEGY };
	if (key === BROKE_RULE_HABIT) return { ruleCheck: RuleOutcome.Violated };
	return { mistake: mistakeIn(key) };
}

/** The habit with the lowest result first. A trade with two habits is in both groups. */
export function habitGroups(
	trades: (InsightTrade & { habits: string[] })[],
): InsightGroup[] {
	const keys = new Set(trades.flatMap((trade) => trade.habits));
	return Array.from(keys, (key) =>
		summarizeInsight(
			key,
			habitName(key),
			trades.filter((trade) => trade.habits.includes(key)),
		),
	).sort((a, b) => a.totalPnl - b.totalPnl || b.count - a.count);
}

export const countWithMistake = (trades: Pick<HabitTrade, "habits">[]) =>
	trades.filter(({ habits }) =>
		habits.some((key) => key.startsWith(MISTAKE_PREFIX)),
	).length;

/** A group is a finding from five trades on, and only a losing one asks for something to do. */
export const isFinding = ({
	count,
	totalPnl,
}: Pick<InsightGroup, "count" | "totalPnl">) =>
	count >= HABIT_MIN_TRADES && totalPnl < 0;

const OVERSIZED = "Oversize Position";
const REVENGE = "Revenge Trading";

/** The rule that can check the habit, with a first value for the trader to change. Null when no rule can. */
export function habitRule(
	key: string,
	usualRisk: number | null,
): RuleSuggestion | null {
	if (key === MISTAKE_PREFIX + REVENGE) return { afterLosses: 1, minutes: 30 };
	if (key === MISTAKE_PREFIX + OVERSIZED && usualRisk !== null)
		return { riskAmount: usualRisk };
	return null;
}

const GROUP_RULES: Partial<Record<HabitGroup, RuleSuggestion>> = {
	[HabitGroup.AfterLoss]: { afterLosses: 1, minutes: 30 },
	[HabitGroup.WaitUnder15]: { afterLosses: 1, minutes: 15 },
	[HabitGroup.WaitUnder60]: { afterLosses: 1, minutes: 60 },
	[HabitGroup.WaitUnder240]: { afterLosses: 1, minutes: 240 },
};

/** For a place in the day, the limit that leaves the trades before it. */
export function groupRule(group: HabitGroup): RuleSuggestion | null {
	const before = DAY_ORDER_GROUPS.indexOf(group);
	if (before > 0) return { tradesPerDay: before };
	return GROUP_RULES[group] ?? null;
}
