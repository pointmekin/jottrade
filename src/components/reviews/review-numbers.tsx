import { Link } from "@tanstack/react-router";
import type { Review } from "@/hooks/use-review-editor";
import type { ReviewKind } from "@/lib/review";
import { reviewChanges } from "@/lib/review-discrepancies";
import { frozenTrades } from "@/lib/review-trades";
import { traderNote } from "@/lib/trade-note";
import { ReviewImportChanges } from "./review-import-changes";
import { ReviewResults } from "./review-results";
import { ReviewRuleViolations } from "./review-rule-violations";
import { ReviewSourceFills } from "./review-source-fills";

/** Everything behind the review: the results, the broken rules and the source records. */
export function ReviewNumbers({
	review,
	completed,
	portfolioId,
	kind,
}: {
	review: Review;
	completed: boolean;
	portfolioId: number;
	kind: ReviewKind;
}) {
	const { trades, flows, total } = reviewChanges(review);
	const currencyChanged = review.currency !== review.liveCurrency;
	const start = review.window.periodStart;
	return (
		<div className="space-y-6">
			<ReviewResults
				results={
					completed && review.period?.resultSnapshot
						? review.period.resultSnapshot
						: review.sources.results
				}
				currency={completed ? review.currency : review.liveCurrency}
				label={completed ? "Results when completed" : "Current period results"}
			/>
			{completed && (total > 0 || currencyChanged) && (
				<section aria-label="Changes since" className="space-y-4">
					<p className="text-sm">
						Current records differ from this completed review. {trades.added}{" "}
						trades and {flows.added} cash flows added;{" "}
						{trades.changed + flows.changed} changed;{" "}
						{trades.removed + flows.removed} moved outside the period. The
						completed snapshot is retained.
					</p>
					<ReviewImportChanges changes={review.importChanges} />
					<ReviewResults
						results={review.sources.results}
						currency={review.liveCurrency}
						label="Current period results"
					/>
				</section>
			)}
			<ReviewRuleViolations
				portfolioId={portfolioId}
				kind={kind}
				window={review.window}
			/>
			<ReviewSources review={review} completed={completed} />
			<Link
				to="/reviews"
				search={{ kind, day: start, start, account: portfolioId }}
				className="inline-flex items-center text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline pointer-coarse:min-h-9"
			>
				Link to this account and period
			</Link>
		</div>
	);
}
function ReviewSources({
	review,
	completed,
}: {
	review: Review;
	completed: boolean;
}) {
	const trades = completed
		? frozenTrades(review.tradeLinks)
		: review.sources.trades;
	const flows = completed
		? review.flowLinks
				.filter((link) => link.includedInSnapshot)
				.map((link) => link.snapshot)
		: review.sources.flows;
	return (
		<section aria-label="Source records" className="space-y-3">
			<h3 className="text-sm font-medium">Source records</h3>
			{trades.length === 0 && (
				<p className="text-sm text-muted-foreground">
					No trades in this period.
				</p>
			)}
			<ul className="divide-y">
				{trades.map((trade) => (
					<li key={trade.id} className="py-2">
						<Link
							to="/trades/$tradeId"
							params={{ tradeId: String(trade.id) }}
							className="inline-flex items-center text-sm underline pointer-coarse:min-h-9"
						>
							{trade.symbol} · Trade #{trade.id}
						</Link>
						{trade.fills && (
							<ReviewSourceFills
								symbol={trade.symbol}
								fills={trade.fills}
								currency={completed ? review.currency : review.liveCurrency}
							/>
						)}
						{trade.executionFacts && (
							<details className="text-xs">
								<summary>Execution facts</summary>
								<pre className="overflow-auto whitespace-pre-wrap">
									{JSON.stringify(trade.executionFacts, null, 2)}
								</pre>
							</details>
						)}
						{traderNote(trade.notes) && (
							<p className="whitespace-pre-wrap text-base text-pen">
								{traderNote(trade.notes)}
							</p>
						)}
					</li>
				))}
			</ul>
			{flows.length > 0 && (
				<>
					<h4 className="text-sm font-medium">Cash-flow sources</h4>
					<ul className="space-y-2 text-xs">
						{flows.map((flow) => (
							<li key={flow.id}>
								#{flow.id} · {flow.kind} · {flow.amount}{" "}
								{completed ? review.currency : review.liveCurrency}
								{flow.brokerFacts && (
									<details>
										<summary>Adjustment facts</summary>
										<pre className="overflow-auto whitespace-pre-wrap">
											{JSON.stringify(flow.brokerFacts, null, 2)}
										</pre>
									</details>
								)}
								{flow.note && <p className="text-pen">{flow.note}</p>}
							</li>
						))}
					</ul>
				</>
			)}
		</section>
	);
}
