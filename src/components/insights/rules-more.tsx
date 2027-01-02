import { useSearch } from "@tanstack/react-router";
import { BarTable } from "@/components/insights/bar-table";
import { InsightQuery } from "@/components/insights/insight-query";
import { InsightSection } from "@/components/insights/insight-section";
import { ViolationList } from "@/components/insights/rule-violations";
import { Button } from "@/components/ui/button";
import { useDashboardAnalytics } from "@/hooks/use-dashboard-analytics";
import { INSIGHT_FOOTER } from "@/lib/insights";
import { ChartGroup, drillDownSearch } from "@/lib/journal-search";
import type { RiskRuleKind } from "@/lib/risk-rule-evaluation";
import { RULE_LABEL, versionsText } from "@/lib/risk-rule-format";
import { RULES_DISCLAIMER } from "@/lib/risk-rules";
import { dayEndsText } from "@/lib/trading-day";
import type { RuleInsightsResult } from "@/server/riskRuleActions";

function EntryChecks() {
	const search = useSearch({ from: "/_authenticated/insights" });
	const { advanced } = useDashboardAnalytics(search);
	return (
		<InsightQuery query={advanced} name="rule checks">
			{({ byRuleCheck, insightCoverage, riskMetrics }) =>
				byRuleCheck.length > 0 && (
					<InsightSection
						title="Result by the check at entry"
						detail={`${insightCoverage.ruleChecked} of ${riskMetrics.closedTrades} closed trades have a rule check.`}
					>
						<BarTable
							label="Result by rule check"
							groupHead="Check"
							rows={byRuleCheck}
							searchOf={(key) => drillDownSearch(ChartGroup.RuleCheck, key)}
						/>
						<p className="text-xs text-muted-foreground">{INSIGHT_FOOTER}</p>
					</InsightSection>
				)
			}
		</InsightQuery>
	);
}

/** A row of the rules goes to this section. */
export const BREAKS_ID = "rule-breaks";

/** Each break, and the results by the check at entry. */
export function RulesMore({
	data,
	kind,
	onShowAll,
}: {
	data: RuleInsightsResult;
	/** Only the breaks of this rule, or all of them. */
	kind: RiskRuleKind | null;
	onShowAll: () => void;
}) {
	const violations = kind
		? data.violations.filter((violation) => violation.kind === kind)
		: data.violations;
	return (
		<>
			{violations.length > 0 && (
				<InsightSection
					id={BREAKS_ID}
					title={kind ? `Breaks of ${RULE_LABEL[kind]}` : "Every break"}
					actions={
						kind && (
							<Button variant="outline" size="sm" onClick={onShowAll}>
								Show every break
							</Button>
						)
					}
				>
					<ViolationList key={kind} violations={violations} />
				</InsightSection>
			)}
			<EntryChecks />
			<p role="note" className="text-xs text-muted-foreground">
				{`Days end ${dayEndsText(data.clocks) || "at midnight in your review timezone"}. Rules ${versionsText(data.versions)}. `}
				{RULES_DISCLAIMER}
			</p>
		</>
	);
}
