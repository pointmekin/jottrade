import { type HabitRow, habitRows } from "./habit-finding";
import type { InsightTrade } from "./insight-groups";
import {
	DAY_ORDER_GROUPS,
	HABIT_GROUP_LABEL,
	HabitGroup,
	type HabitTrade,
} from "./insights";
import { NO_STRATEGY } from "./journal-search";
import { type AddCheck, AddOutcome } from "./losing-add";
import { RuleOutcome } from "./risk-rule-evaluation";
import type { RuleSuggestion } from "./rule-suggestion";
import { mistakeLabel, mistakesOf } from "./trade";

const NO_STRATEGY_HABIT = "no-strategy";
const BROKE_RULE_HABIT = "broke-rule";
const MISTAKE_PREFIX = "mistake:";

const mistakeIn = (key: string) => key.slice(MISTAKE_PREFIX.length);

type JournalTrade = InsightTrade & {
	setupId: number | null;
	mistake: string | null;
};

/** The habits of one trade. It can have several mistakes, no strategy and a broken rule. */
export function habitsOf(
	trade: Pick<JournalTrade, "id" | "mistake" | "setupId">,
	{
		ruleCheck,
		usesStrategies,
	}: { ruleCheck: Map<number, RuleOutcome>; usesStrategies: boolean },
): string[] {
	const habits = mistakesOf(trade.mistake).map(
		(mistake) => MISTAKE_PREFIX + mistake,
	);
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
): HabitRow[] {
	const keys = new Set(trades.flatMap((trade) => trade.habits));
	const rowOf = habitRows(trades);
	return Array.from(keys, (key) =>
		rowOf(key, habitName(key), (trade) => trade.habits.includes(key)),
	).sort((a, b) => a.totalPnl - b.totalPnl || b.count - a.count);
}

/** The groups that come from the trades around a trade, in a fixed order, without the empty ones. */
export function orderRows<T extends InsightTrade>(
	trades: T[],
	order: HabitGroup[],
	groupOf: (trade: T) => HabitGroup | undefined,
): HabitRow[] {
	const rowOf = habitRows(trades);
	return order
		.map((group) =>
			rowOf(
				group,
				HABIT_GROUP_LABEL[group],
				(trade) => groupOf(trade) === group,
			),
		)
		.filter(({ count }) => count > 0);
}

/**
 * The closed trades that added to a losing trade. A trade that is not known is
 * in neither side of the comparison, so it does not count as good.
 */
export function losingAddRows<T extends InsightTrade>(
	trades: T[],
	checks: Map<number, AddCheck>,
) {
	const outcomeOf = ({ id }: T) => checks.get(id)?.outcome;
	const known = trades.filter(
		(trade) => outcomeOf(trade) !== AddOutcome.Unknown,
	);
	return {
		rows: orderRows(known, [HabitGroup.AddedToLosing], (trade) =>
			outcomeOf(trade) === AddOutcome.Added
				? HabitGroup.AddedToLosing
				: undefined,
		),
		notKnown: trades.length - known.length,
	};
}

export const countWithMistake = (trades: Pick<HabitTrade, "habits">[]) =>
	trades.filter(({ habits }) =>
		habits.some((key) => key.startsWith(MISTAKE_PREFIX)),
	).length;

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
