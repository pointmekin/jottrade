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
	type RiskCohort,
} from "@/lib/insights";
import { habitGroupSearch, type ScopeSearch } from "@/lib/journal-search";
import { plural } from "@/lib/risk-rule-format";

function changeText(change: number) {
	if (change === 0) return "You risk the same after a loss.";
	return `You risk ${Math.abs(change)}% ${change > 0 ? "more" : "less"} after a loss.`;
}

/** Neutral, because a risk is not a result. */
function RiskRow({
	label,
	cohort: { tradeIds, withRisk, medianRisk },
	largest,
	search,
}: {
	label: string;
	cohort: RiskCohort;
	largest: number;
	search?: Partial<ScopeSearch>;
}) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const count = plural(tradeIds.length, "trade");
	return (
		<li>
			<p className="flex items-baseline justify-between gap-3">
				<span>
					{label}{" "}
					<span className="text-xs text-muted-foreground">
						{withRisk < tradeIds.length && `risk known for ${withRisk} of `}
						{search && tradeIds.length > 0 ? (
							<ScopeTradesLink search={search}>{count}</ScopeTradesLink>
						) : (
							count
						)}
					</span>
				</span>
				<span className="shrink-0 tabular-nums">
					{medianRisk === null
						? "Not known"
						: formatMoney(medianRisk, currency)}
				</span>
			</p>
			<span aria-hidden className="mt-1 block h-2 border-l border-edge">
				<span
					className="block h-full rounded-xs bg-muted-foreground"
					style={{ width: `${((medianRisk ?? 0) / (largest || 1)) * 100}%` }}
				/>
			</span>
		</li>
	);
}

export function SizingFinding({ sizing }: { sizing: Finding }) {
	const afterLossSearch = habitGroupSearch(
		useScopeSearch(),
		HabitGroup.AfterLoss,
	);
	const { afterLoss, other, change } = sizing;
	const total = afterLoss.tradeIds.length + other.tradeIds.length;
	if (total === 0) return null;
	const largest = Math.max(afterLoss.medianRisk ?? 0, other.medianRisk ?? 0);

	return (
		<InsightSection
			title="Sizing after a loss"
			detail={
				<>
					{
						"Your usual risk (the median) on the first trade after a loss, and on the rest of your "
					}
					<ScopeTradesLink>{plural(total, "closed trade")}</ScopeTradesLink>.
				</>
			}
		>
			<ul className="mt-3 space-y-3 text-sm">
				<RiskRow
					label="After a loss"
					cohort={afterLoss}
					largest={largest}
					search={afterLossSearch}
				/>
				<RiskRow label="Other trades" cohort={other} largest={largest} />
			</ul>
			{change === null ? (
				<p className="mt-3 text-xs text-muted-foreground">
					{`Too few to compare. Each row needs ${FINDING_MIN_TRADES} trades with a known risk.`}
				</p>
			) : (
				<p className="mt-3 flex flex-wrap items-center gap-3 text-sm">
					{changeText(change)}
					<AddToReviewButton
						text={() => sizingFindingText({ ...sizing, change })}
						search={afterLossSearch}
					/>
				</p>
			)}
		</InsightSection>
	);
}
