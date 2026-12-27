import { type HabitRow, isFinding } from "./habit-finding";
import { groupRule, habitRule, habitSearch } from "./habits";
import type { HabitGroup } from "./insights";
import { habitGroupSearch, type ScopeSearch } from "./journal-search";
import type { RuleSuggestion } from "./rule-suggestion";
import { TradeStatus } from "./trade";

export type HomeFinding = {
	row: HabitRow & { othersAvg: number };
	rule: RuleSuggestion | null;
	/** The Trades filter with the same trades. */
	search: Partial<ScopeSearch>;
};

type FindingGroups = {
	habits: HabitRow[];
	sequence: HabitRow[];
	dayOrder: HabitRow[];
	usualRisk: number | null;
};

const MAX_FINDINGS = 3;

/**
 * The findings that lost the most, worst first. A place in the order of trading
 * is a habit only when a rule can change it: "1st trade of the day" is not one.
 */
export function homeFindings(
	{ habits, sequence, dayOrder, usualRisk }: FindingGroups,
	scope: Partial<ScopeSearch>,
): HomeFinding[] {
	const orders = [...sequence, ...dayOrder].flatMap((row) => {
		const rule = groupRule(row.key as HabitGroup);
		return rule
			? [{ row, rule, search: habitGroupSearch(scope, row.key) }]
			: [];
	});
	const mistakes = habits.map((row) => ({
		row,
		rule: habitRule(row.key, usualRisk),
		search: { ...habitSearch(row.key), status: TradeStatus.Closed },
	}));
	return [...mistakes, ...orders]
		.flatMap(({ row, ...finding }) =>
			isFinding(row) ? [{ row, ...finding }] : [],
		)
		.sort((a, b) => a.row.totalPnl - b.row.totalPnl)
		.slice(0, MAX_FINDINGS);
}
