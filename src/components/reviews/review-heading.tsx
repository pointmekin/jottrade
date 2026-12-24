import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Review } from "@/hooks/use-review-editor";
import { formatMoney } from "@/lib/currency";
import { METRIC_TONE_CLASS, toneOf } from "@/lib/metric";
import { frozenTrades, wonInReview } from "@/lib/review-trades";
import { plural } from "@/lib/risk-rule-format";

/** The day or week, and the way to the ones around it. On a phone the date opens the list. */
export function ReviewHeading({
	title,
	unit,
	onOpenList,
	onStep,
}: {
	title: string;
	unit: "day" | "week";
	onOpenList: () => void;
	onStep: (direction: 1 | -1) => void;
}) {
	return (
		<div className="mx-auto flex w-full min-w-0 max-w-[39rem] items-center justify-between gap-2">
			<h2 className="min-w-0 text-xl font-medium tracking-[-0.01em]">
				<span className="hidden md:inline">{title}</span>
				<button
					type="button"
					aria-haspopup="dialog"
					className="-ml-1 inline-flex min-h-10 items-center gap-1.5 rounded-md px-1 text-left md:hidden"
					onClick={onOpenList}
				>
					{title}
					<ChevronDown
						aria-hidden
						strokeWidth={1.5}
						className="size-4 shrink-0 text-faint"
					/>
				</button>
			</h2>
			<div className="flex shrink-0 items-center gap-1">
				<Button
					variant="ghost"
					size="icon"
					aria-label={`Previous ${unit}`}
					onClick={() => onStep(-1)}
				>
					<ChevronLeft strokeWidth={1.5} />
				</Button>
				<Button
					variant="ghost"
					size="icon"
					aria-label={`Next ${unit}`}
					onClick={() => onStep(1)}
				>
					<ChevronRight strokeWidth={1.5} />
				</Button>
			</div>
		</div>
	);
}

/** One line: the result of the trades, how many there were, and how many won. */
export function ReviewResultLine({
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
	if (trades.length === 0)
		return <p className="text-sm text-muted-foreground">No trades</p>;
	const results =
		(isComplete && review.period?.resultSnapshot) || review.sources.results;
	const netPnl = results.tradePnl === null ? null : Number(results.tradePnl);
	const counts = [
		plural(trades.length, "trade"),
		results.closedTradeCount > 0 && `${wonInReview(trades)} won`,
	];
	return (
		<p className="text-sm text-muted-foreground">
			{netPnl === null ? (
				"Result not known"
			) : (
				<span className={METRIC_TONE_CLASS[toneOf(netPnl)]}>
					{formatMoney(netPnl, currency, { signed: true })}
				</span>
			)}{" "}
			{counts.filter(Boolean).join(", ")}
		</p>
	);
}
