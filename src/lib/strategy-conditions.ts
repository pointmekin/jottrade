import { type GroupSummary, summarizeGroup } from "./group-summary";
import type { PlaybookCriterion } from "./playbook";
import { CriterionResult, type PlaybookCheck } from "./playbook-check";

export type ConditionResult = {
	criterion: PlaybookCriterion;
	met: GroupSummary;
	missed: GroupSummary;
};

/**
 * What the trades did when a condition of the current playbook was met or
 * missed, from the trader's own checks. A check for another strategy or for an
 * older text is stale, and a condition without an answer is in neither group.
 */
export function conditionResults(
	criteria: PlaybookCriterion[],
	strategyId: number,
	trades: { netPnl: number; playbookCheck: PlaybookCheck | null }[],
): ConditionResult[] {
	const checked = trades.filter(
		({ playbookCheck }) => playbookCheck?.strategyId === strategyId,
	);
	return criteria.map((criterion) => {
		const summarize = (result: CriterionResult) =>
			summarizeGroup(
				checked
					.filter(({ playbookCheck }) =>
						playbookCheck?.items.some(
							(item) =>
								item.id === criterion.id &&
								item.text === criterion.text &&
								item.result === result,
						),
					)
					.map(({ netPnl }) => netPnl),
			);
		return {
			criterion,
			met: summarize(CriterionResult.Followed),
			missed: summarize(CriterionResult.Broke),
		};
	});
}
