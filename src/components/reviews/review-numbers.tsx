import { Panel } from "@/components/panel";
import type { Review } from "@/hooks/use-review-editor";
import { ReviewKind } from "@/lib/review";
import { reviewChanges } from "@/lib/review-discrepancies";
import { frozenTrades } from "@/lib/review-trades";
import { plural } from "@/lib/risk-rule-format";
import { ReviewImportChanges } from "./review-import-changes";
import { ReviewResults } from "./review-results";
import { ReviewRuleViolations } from "./review-rule-violations";
import { ReviewSources } from "./review-sources";

/** What the records have now that the finished review did not freeze. */
function ChangesSince({ review, unit }: { review: Review; unit: Unit }) {
	const { trades, flows, total } = reviewChanges(review);
	if (total === 0 && review.currency === review.liveCurrency) return null;
	const added = trades.added + flows.added;
	const changed = trades.changed + flows.changed;
	const removed = trades.removed + flows.removed;
	const counts = [
		added > 0 && `${plural(added, "record")} added`,
		changed > 0 && `${plural(changed, "record")} changed`,
		removed > 0 && `${plural(removed, "record")} no longer in this ${unit}`,
	].filter(Boolean);
	return (
		<section aria-label="Changes since" className="space-y-4 pt-2">
			<div className="space-y-0.5 text-sm">
				<p className="font-medium">Since you finished this review</p>
				<p className="text-muted-foreground">
					{counts.length > 0 && `${counts.join(", ")}. `}
					Above are the numbers that you finished with. Below are the numbers
					now.
				</p>
			</div>
			<ReviewResults
				results={review.sources.results}
				trades={review.sources.trades}
				currency={review.liveCurrency}
				label="Results now"
				unit={unit}
			/>
			<ReviewImportChanges changes={review.importChanges} />
		</section>
	);
}

type Unit = "day" | "week";

/** The result, the broken rules and the records that they come from. */
export function ReviewNumbers({
	review,
	isComplete,
	portfolioId,
	kind,
}: {
	review: Review;
	isComplete: boolean;
	portfolioId: number;
	kind: ReviewKind;
}) {
	const unit = kind === ReviewKind.Weekly ? "week" : "day";
	const frozen = isComplete ? review.period?.resultSnapshot : null;
	return (
		<Panel
			heading="h3"
			title="Result"
			label={`The ${unit} in numbers`}
			className="space-y-4"
		>
			<ReviewResults
				results={frozen ?? review.sources.results}
				trades={
					isComplete ? frozenTrades(review.tradeLinks) : review.sources.trades
				}
				currency={isComplete ? review.currency : review.liveCurrency}
				label="Results"
				isLead
				unit={unit}
			/>
			<ReviewRuleViolations
				portfolioId={portfolioId}
				kind={kind}
				window={review.window}
				hasTrades={review.sources.trades.length > 0}
			/>
			<ReviewSources review={review} isComplete={isComplete} />
			{isComplete && <ChangesSince review={review} unit={unit} />}
		</Panel>
	);
}
