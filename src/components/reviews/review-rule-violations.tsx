import { Link } from "@tanstack/react-router";
import { Check, TriangleAlert } from "lucide-react";
import { ViolationItem } from "@/components/insights/rule-violations";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrency } from "@/hooks/use-currency";
import { useReviewRules } from "@/hooks/use-review-rules";
import { PeriodPreset } from "@/lib/period";
import { ReviewKind, type ReviewWindow } from "@/lib/review";
import { plural, RULE_LABEL } from "@/lib/risk-rule-format";
import { RULES_DISCLAIMER } from "@/lib/risk-rules";
import type { RuleComplianceResult } from "@/server/riskRuleActions";

function ViolationsTitle({ unit, count }: { unit: string; count: number }) {
	return (
		<h4 className="flex items-center gap-1.5 text-sm font-medium">
			{count > 0 ? (
				<TriangleAlert aria-hidden className="size-4 text-warning" />
			) : (
				<Check aria-hidden className="size-4 text-success" />
			)}
			{`Broken rules this ${unit} (${count})`}
		</h4>
	);
}

function DayViolations({ compliance }: { compliance: RuleComplianceResult }) {
	const currency = useCurrency();
	const { violations } = compliance;
	return (
		<>
			<ViolationsTitle unit="day" count={violations.length} />
			{violations.length === 0 ? (
				<p className="text-sm">No broken rules.</p>
			) : (
				<ul className="space-y-2">
					{violations.map((violation) => (
						<ViolationItem
							key={`${violation.kind}-v${violation.version}-${violation.dayKey}-${violation.tradeId}`}
							violation={violation}
							currency={currency}
						/>
					))}
				</ul>
			)}
		</>
	);
}

function WeekViolations({
	compliance,
	bounds,
}: {
	compliance: RuleComplianceResult;
	bounds: { dateFrom: string; dateTo: string };
}) {
	return (
		<>
			<ViolationsTitle unit="week" count={compliance.violations.length} />
			{compliance.tallies.length === 0 ? (
				<p className="text-sm">No broken rules.</p>
			) : (
				<ul className="space-y-1 text-sm">
					{compliance.tallies.map((tally) => (
						<li
							key={tally.kind}
						>{`${RULE_LABEL[tally.kind]}: broken ${plural(tally.violated, "time")}`}</li>
					))}
				</ul>
			)}
			<Link
				to="/insights/rules"
				search={{ period: PeriodPreset.Custom, ...bounds }}
				className="inline-flex min-h-11 items-center rounded-sm text-sm underline focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0"
			>
				Open the week in Insights
			</Link>
		</>
	);
}

/** Reads today's rule compliance for the review window; the saved review snapshot does not include it. */
export function ReviewRuleViolations({
	portfolioId,
	kind,
	window,
}: {
	portfolioId: number;
	kind: ReviewKind;
	window: ReviewWindow;
}) {
	const { bounds, query } = useReviewRules(portfolioId, window);
	if (query.isPending) return <Skeleton className="h-20 w-full" />;
	if (query.isError)
		return (
			<section className="flex flex-wrap items-center gap-2 text-sm">
				<p role="alert">The rules did not load.</p>
				<Button variant="outline" size="sm" onClick={() => query.refetch()}>
					Retry
				</Button>
			</section>
		);
	if (!query.data) return null;
	return (
		<section
			aria-label="Broken rules"
			className="space-y-3 border-t border-edge pt-4"
		>
			{kind === ReviewKind.Weekly ? (
				<WeekViolations compliance={query.data} bounds={bounds} />
			) : (
				<DayViolations compliance={query.data} />
			)}
			<p role="note" className="text-xs text-muted-foreground">
				{RULES_DISCLAIMER}
			</p>
		</section>
	);
}
