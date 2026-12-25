import { Link } from "@tanstack/react-router";
import type { Review } from "@/hooks/use-review-editor";
import { formatMoney } from "@/lib/currency";
import { nextDayKey } from "@/lib/date";
import { METRIC_TONE_CLASS, toneOf } from "@/lib/metric";
import { ReviewKind, reviewClock } from "@/lib/review";
import { reviewRowLabel } from "@/lib/review-period";
import { frozenTrades, reviewDays } from "@/lib/review-trades";
import { plural } from "@/lib/risk-rule-format";
import { cn } from "@/lib/utils";

/** The days of a week. The trades of a day, with their notes, are one press away. */
export function ReviewWeekDays({
	review,
	isComplete,
	currency,
}: {
	review: Review;
	isComplete: boolean;
	currency: string;
}) {
	const trades = isComplete
		? frozenTrades(review.tradeLinks)
		: review.sources.trades;
	const days = reviewDays(trades, reviewClock(review.window));
	return (
		<section aria-label="Day by day">
			<h3 className="text-sm text-muted-foreground">Day by day</h3>
			{days.length === 0 && (
				<p className="mt-2 text-sm">
					No trades closed in this week. You can still write the plan and finish
					the review.
				</p>
			)}
			<ul className="mt-1 divide-y divide-border">
				{days.map(({ day, netPnl, tradeCount }) => (
					<li key={day}>
						<Link
							to="/reviews"
							search={(previous) => ({
								...previous,
								kind: ReviewKind.Daily,
								day,
								start: undefined,
							})}
							className="-mx-2 grid min-h-[35px] grid-cols-[1fr_auto_6rem] items-center gap-4 rounded-md px-2 text-sm hover:bg-hover pointer-coarse:min-h-10"
						>
							<span>
								{reviewRowLabel(
									{ start: day, endExclusive: nextDayKey(day) },
									review.window.periodStart,
								)}
							</span>
							<span className="text-muted-foreground">
								{plural(tradeCount, "trade")}
							</span>
							<span
								className={cn("text-right", METRIC_TONE_CLASS[toneOf(netPnl)])}
							>
								{formatMoney(netPnl, currency, { signed: true })}
							</span>
						</Link>
					</li>
				))}
			</ul>
		</section>
	);
}
