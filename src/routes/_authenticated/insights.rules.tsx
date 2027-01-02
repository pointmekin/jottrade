import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { AccountRequired } from "@/components/account/account-required";
import { EmptyField } from "@/components/empty-state";
import { InsightQuery } from "@/components/insights/insight-query";
import { MoreLine } from "@/components/insights/more-line";
import { RuleDays } from "@/components/insights/rule-days";
import { RulesMore } from "@/components/insights/rules-more";
import { RulesTable } from "@/components/insights/rules-table";
import { Button } from "@/components/ui/button";
import { useRuleInsights } from "@/hooks/use-insights";
import { pageTitle } from "@/lib/page-title";
import type { RiskRuleKind } from "@/lib/risk-rule-evaluation";
import { plural } from "@/lib/risk-rule-format";
import { hasRiskRules } from "@/lib/risk-rules";
import type { RuleInsightsResult } from "@/server/riskRuleActions";

export const Route = createFileRoute("/_authenticated/insights/rules")({
	head: pageTitle("Rules"),
	component: RulesPage,
});

function NoRules() {
	return (
		<EmptyField className="min-h-0 border-0 py-12">
			<p className="font-medium">No rules for this account yet</p>
			<p className="mt-1 max-w-sm text-sm text-muted-foreground">
				Set a limit for risk, daily loss, trades per day or a wait after a loss.
				This page then shows how well you keep it.
			</p>
			<Button asChild variant="outline" className="mt-4">
				<Link to="/settings/rules">Set your rules</Link>
			</Button>
		</EmptyField>
	);
}

function RulesPage() {
	return (
		<AccountRequired reason="Trading rules belong to one account.">
			{() => <AccountRules />}
		</AccountRequired>
	);
}

function AccountRules() {
	const query = useRuleInsights();
	return (
		<InsightQuery query={query} name="rules">
			{(data) =>
				data &&
				(data.tallies.length > 0 || hasRiskRules(data.currentRules ?? {})) ? (
					<Rules data={data} />
				) : (
					<NoRules />
				)
			}
		</InsightQuery>
	);
}

function Rules({ data }: { data: RuleInsightsResult }) {
	const [isOpen, setIsOpen] = useState(false);
	const [kind, setKind] = useState<RiskRuleKind | null>(null);
	return (
		<div className="space-y-4">
			{data.scopeIgnored && (
				<p className="text-sm text-muted-foreground">
					Rules use the account and the period only, not your filters.
				</p>
			)}
			{data.days.length > 0 ? (
				<RuleDays days={data.days} />
			) : (
				<p className="text-sm text-muted-foreground">
					No days or trades under the rules in this period.
				</p>
			)}
			<RulesTable
				data={data}
				onOpenBreaks={(next) => {
					setKind(next);
					setIsOpen(true);
				}}
			/>
			<MoreLine
				label={
					data.violations.length
						? `Every break (${plural(data.violations.length, "break")}), and results by rule check`
						: "Results by rule check"
				}
				isOpen={isOpen}
				onOpenChange={setIsOpen}
			>
				<RulesMore data={data} kind={kind} onShowAll={() => setKind(null)} />
			</MoreLine>
		</div>
	);
}
