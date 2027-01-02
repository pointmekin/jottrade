import { AddToReviewButton } from "@/components/dashboard/add-to-review-button";
import { InsightSection } from "@/components/insights/insight-section";
import { ScopeTradesLink } from "@/components/scope-trades-link";
import { useCurrency } from "@/hooks/use-currency";
import { useMoney } from "@/hooks/use-money";
import { useScopeSearch } from "@/hooks/use-scope-search";
import { sizingFindingText } from "@/lib/insight-review";
import {
	FINDING_MIN_TRADES,
	type SizingFinding as Finding,
	HabitGroup,
	INSIGHT_FOOTER,
	type RiskCohort,
} from "@/lib/insights";
import { habitGroupSearch } from "@/lib/journal-search";
import { plural } from "@/lib/risk-rule-format";

function CohortLine({
	label,
	cohort,
	currency,
}: {
	label: string;
	cohort: RiskCohort;
	currency: string;
}) {
	const { formatMoney } = useMoney();
	const median =
		cohort.medianRisk === null
			? "no median"
			: `median ${formatMoney(cohort.medianRisk, currency)}`;
	return (
		<p>
			<span className="font-medium">{label}</span>
			<span className="text-muted-foreground">
				{` · ${cohort.withRisk} of ${plural(cohort.tradeIds.length, "trade")} with initial risk · ${median}`}
			</span>
		</p>
	);
}

export function SizingFinding({ sizing }: { sizing: Finding }) {
	const currency = useCurrency();
	const afterLossSearch = habitGroupSearch(
		useScopeSearch(),
		HabitGroup.AfterLoss,
	);
	const { afterLoss, other, change } = sizing;
	const total = afterLoss.tradeIds.length + other.tradeIds.length;
	if (total === 0) return null;
	const smallest = Math.min(afterLoss.withRisk, other.withRisk);

	return (
		<InsightSection
			title="Sizing after a loss"
			detail={
				<>
					{
						"Median initial risk of the first trade after a losing trade, against the median of the other "
					}
					<ScopeTradesLink>{plural(total, "closed trade")}</ScopeTradesLink>
					{` in scope. Each group needs ${FINDING_MIN_TRADES} trades with initial risk.`}
				</>
			}
		>
			<div className="mt-3 space-y-1 text-sm">
				<CohortLine
					label="After a loss"
					cohort={afterLoss}
					currency={currency}
				/>
				<CohortLine label="Other" cohort={other} currency={currency} />
			</div>
			<div className="mt-2 text-sm">
				{change === null ? (
					<span className="text-xs text-muted-foreground">
						{`Not enough trades with initial risk (${smallest} of ${FINDING_MIN_TRADES})`}
					</span>
				) : (
					<span className="flex flex-wrap items-center gap-3">
						<span className="tabular-nums">
							{`${change > 0 ? "+" : ""}${change}% median risk after a loss`}
						</span>
						<AddToReviewButton
							text={() => sizingFindingText({ ...sizing, change })}
							search={afterLossSearch}
						/>
					</span>
				)}
			</div>
			{afterLoss.tradeIds.length > 0 && (
				<p className="mt-2 text-sm">
					<ScopeTradesLink search={afterLossSearch}>
						{`Open the ${plural(afterLoss.tradeIds.length, "trade")} after a loss`}
					</ScopeTradesLink>
				</p>
			)}
			<p className="mt-3 text-xs text-muted-foreground">{INSIGHT_FOOTER}</p>
		</InsightSection>
	);
}
