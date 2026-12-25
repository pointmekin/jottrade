import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { Panel } from "@/components/panel";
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
	if (days.length === 0) return null;
	return (
		<Panel
			heading="h3"
			title="Day by day"
			description="Open a day to see its trades and your notes."
		>
			<ul className="divide-y divide-edge">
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
							className="-mx-2 grid min-h-[35px] grid-cols-[1fr_auto_6rem_auto] items-center gap-4 rounded-md px-2 text-sm hover:bg-hover pointer-coarse:min-h-10"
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
							<ChevronRight aria-hidden className="size-4 text-faint" />
						</Link>
					</li>
				))}
			</ul>
		</Panel>
	);
}
