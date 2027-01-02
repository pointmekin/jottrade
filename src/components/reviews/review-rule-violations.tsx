import { Link } from "@tanstack/react-router";
import { Check, TriangleAlert } from "lucide-react";
import { HoverDetail } from "@/components/hover-detail";
import { ViolationItem } from "@/components/insights/rule-violations";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrency } from "@/hooks/use-currency";
import { useReviewRules } from "@/hooks/use-review-rules";
import { PeriodPreset } from "@/lib/period";
import { ReviewKind, type ReviewWindow } from "@/lib/review";
import { plural, RULE_LABEL } from "@/lib/risk-rule-format";
import { RULES_DISCLAIMER } from "@/lib/risk-rules";
import { cn } from "@/lib/utils";
import type { RuleComplianceResult } from "@/server/riskRuleActions";

function ViolationsTitle({ count }: { count: number }) {
	const Icon = count > 0 ? TriangleAlert : Check;
	return (
		<h4 className="text-sm">
			<HoverDetail
				detail={RULES_DISCLAIMER}
				className="inline-flex items-center gap-1.5 pointer-coarse:min-h-11"
			>
				<Icon
					aria-hidden
					strokeWidth={1.5}
					className={cn("size-4", count > 0 && "text-warning")}
				/>
				{count > 0 ? plural(count, "broken rule") : "No broken rules"}
			</HoverDetail>
		</h4>
	);
}

function DayViolations({ compliance }: { compliance: RuleComplianceResult }) {
	const currency = useCurrency();
	const { violations } = compliance;
	return (
		<>
			<ViolationsTitle count={violations.length} />
			{violations.length > 0 && (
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
	const broken = compliance.tallies.filter(({ violated }) => violated > 0);
	return (
		<>
			<ViolationsTitle count={compliance.violations.length} />
			{broken.length > 0 && (
				<ul className="space-y-1 text-sm">
					{broken.map((tally) => (
						<li
							key={tally.kind}
						>{`${RULE_LABEL[tally.kind]}: ${plural(tally.violated, "time")}`}</li>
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
	hasTrades,
}: {
	portfolioId: number;
	kind: ReviewKind;
	window: ReviewWindow;
	hasTrades: boolean;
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
	if (!query.data || !(hasTrades || query.data.violations.length > 0))
		return null;
	return (
		<section aria-label="Broken rules" className="space-y-3">
			{kind === ReviewKind.Weekly ? (
				<WeekViolations compliance={query.data} bounds={bounds} />
			) : (
				<DayViolations compliance={query.data} />
			)}
		</section>
	);
}
