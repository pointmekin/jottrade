import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { ResultBar } from "@/components/insights/result-bar";
import { Panel } from "@/components/panel";
import { useMoney } from "@/hooks/use-money";
import type { Review } from "@/hooks/use-review-editor";
import { scaleOf } from "@/lib/bar-scale";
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
	const { formatMoney } = useMoney();
	const trades = isComplete
		? frozenTrades(review.tradeLinks)
		: review.sources.trades;
	const days = reviewDays(trades, reviewClock(review.window));
	if (days.length === 0) return null;
	const scale = scaleOf(days.map(({ netPnl }) => netPnl));
	return (
		<Panel heading="h3" title="Day by day">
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
							className="-mx-2 grid min-h-[35px] grid-cols-[1fr_auto_6rem_auto] items-center gap-x-4 gap-y-1.5 max-sm:py-2 sm:grid-cols-[6rem_4rem_1fr_6rem_auto] rounded-md px-2 text-sm hover:bg-hover pointer-coarse:min-h-11"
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
							<span className="max-sm:order-last max-sm:col-span-full">
								<ResultBar value={netPnl} scale={scale} isThick />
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
