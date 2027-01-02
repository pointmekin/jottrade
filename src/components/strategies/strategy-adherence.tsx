import { BarTable } from "@/components/insights/bar-table";
import { InsightSection } from "@/components/insights/insight-section";
import type { summarizeAdherence } from "@/lib/group-summary";
import { PLAN_ADHERENCE_LABEL, PlanAdherence } from "@/lib/playbook-check";

/** "Followed" is the trader's own answer in review, not a measured fact. */
export function StrategyAdherence({
	strategyId,
	performance,
}: {
	strategyId: number;
	performance: ReturnType<typeof summarizeAdherence>;
}) {
	const isChecked =
		performance[PlanAdherence.Followed].count +
			performance[PlanAdherence.Broken].count >
		0;
	return (
		<InsightSection
			title="Did you follow the plan"
			detail={
				isChecked
					? "You marked each trade Followed or Broke in its review."
					: "Check trades in review to compare followed and broken trades."
			}
		>
			<BarTable
				label="Result by your answer about the plan"
				groupHead="Plan"
				rows={Object.values(PlanAdherence)
					.map((adherence) => ({
						...performance[adherence],
						key: adherence,
						name: PLAN_ADHERENCE_LABEL[adherence],
					}))
					.filter(({ count }) => count > 0)}
				searchOf={(key) => ({
					setupId: String(strategyId),
					adherence: key as PlanAdherence,
				})}
			/>
		</InsightSection>
	);
}
