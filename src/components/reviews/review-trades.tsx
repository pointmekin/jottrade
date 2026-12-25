import { Link } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { TradeChart } from "@/components/journal/trade-chart";
import { TradeMistakes } from "@/components/journal/trade-mistakes";
import { TradeReviewAnnotation } from "@/components/journal/trade-review-annotation";
import { Button } from "@/components/ui/button";
import type { Review } from "@/hooks/use-review-editor";
import { formatMoney } from "@/lib/currency";
import { toDayKey } from "@/lib/date";
import { METRIC_TONE_CLASS, toneOf } from "@/lib/metric";
import { ChartSize } from "@/lib/price-chart";
import type { ReviewTradeSnapshot } from "@/lib/review";
import {
	changesSince,
	closedInReview,
	frozenTrades,
	resultInReview,
} from "@/lib/review-trades";
import { plural } from "@/lib/risk-rule-format";
import {
	mistakeLabel,
	mistakeOf,
	TRADE_SIDE_LABEL,
	TRADE_STATUS_LABEL,
	type Trade,
	type TradeSide,
	TradeStatus,
} from "@/lib/trade";
import { traderNote } from "@/lib/trade-note";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 20;

/** "15:25", and "Dec 21, 15:25" when the trade opened on another date. */
function openedText(entryDate: string, { window }: Review) {
	const date = new Date(entryDate);
	const timeZone = window.timezoneSnapshot;
	const isOnDate = toDayKey(date, timeZone) === window.periodStart;
	return new Intl.DateTimeFormat("en-US", {
		timeZone,
		hour: "2-digit",
		minute: "2-digit",
		hourCycle: "h23",
		...(isOnDate ? {} : { month: "short", day: "numeric" }),
	}).format(date);
}

function stateText(trade: ReviewTradeSnapshot) {
	if (closedInReview(trade)) return "No result";
	const status = trade.status as TradeStatus | null;
	return TRADE_STATUS_LABEL[
		status === TradeStatus.Pending ? status : TradeStatus.Open
	];
}

function TradeInReview({
	trade,
	record,
	review,
	currency,
	children,
}: {
	trade: ReviewTradeSnapshot;
	/** The trade as the journal has it now. It can be gone after the review. */
	record: (Trade & { portfolioId: number }) | undefined;
	review: Review;
	currency: string;
	children: ReactNode;
}) {
	const result = resultInReview(trade);
	const side = TRADE_SIDE_LABEL[trade.side as TradeSide];
	const facts = `${side}, ${openedText(trade.entryDate, review)}`;
	const isPartial = result !== null && !closedInReview(trade);
	return (
		<li
			aria-label={`${trade.symbol} ${facts}`}
			className="gap-x-6 gap-y-2 max-sm:space-y-2 sm:grid sm:grid-cols-[8.5rem_minmax(0,1fr)] sm:grid-rows-[auto_1fr]"
		>
			<div className="flex min-h-6 items-baseline justify-between gap-3 sm:col-start-2">
				<p className="min-w-0 break-words">
					<Link
						to="/trades/$tradeId"
						params={{ tradeId: String(trade.id) }}
						className="mr-2 inline-flex items-center underline-offset-4 hover:underline pointer-coarse:min-h-9"
					>
						{trade.symbol}
					</Link>
					<span className="text-muted-foreground">
						{facts}
						{isPartial && ", partly closed"}
					</span>
				</p>
				{result === null ? (
					<span className="shrink-0 text-muted-foreground">
						{stateText(trade)}
					</span>
				) : (
					<span className={cn("shrink-0", METRIC_TONE_CLASS[toneOf(result)])}>
						{formatMoney(result, currency, { signed: true })}
					</span>
				)}
			</div>
			<div className="sm:col-start-1 sm:row-span-2 sm:row-start-1">
				{record && <TradeChart trade={record} size={ChartSize.Small} />}
			</div>
			<div className="min-w-0 space-y-2 sm:col-start-2">{children}</div>
		</li>
	);
}

/** The trade as the finished review froze it, then what differs now. */
function FrozenTrade({
	trade,
	live,
	currency,
}: {
	trade: ReviewTradeSnapshot;
	live: ReviewTradeSnapshot | undefined;
	currency: string;
}) {
	const changes = changesSince(trade, live, (value) =>
		formatMoney(value, currency, { signed: true }),
	);
	const mistake = mistakeLabel(mistakeOf(trade.mistake));
	return (
		<>
			{traderNote(trade.notes) && (
				<p className="text-base break-words whitespace-pre-wrap text-pen">
					{traderNote(trade.notes)}
				</p>
			)}
			{mistake && <p className="text-sm text-muted-foreground">{mistake}</p>}
			{changes.length > 0 && (
				<p className="text-sm text-muted-foreground">
					<span className="text-warning">Changed since.</span>{" "}
					{changes.join(" ")}
				</p>
			)}
		</>
	);
}

/** Each trade of the day with its note and mistakes. Both are the same records as on the trade page. */
export function ReviewTrades({
	review,
	isComplete,
	currency,
}: {
	review: Review;
	isComplete: boolean;
	currency: string;
}) {
	const [shown, setShown] = useState(PAGE_SIZE);
	const live = new Map(review.sources.trades.map((trade) => [trade.id, trade]));
	const records = new Map(
		review.sources.records.map((record) => [record.id, record]),
	);
	const trades = isComplete
		? frozenTrades(review.tradeLinks)
		: review.sources.trades;
	const ordered = [...trades].sort((a, b) =>
		a.entryDate.localeCompare(b.entryDate),
	);
	const rest = ordered.length - shown;
	return (
		<section aria-label="Your trades">
			<h3 className="text-sm text-muted-foreground">Your trades</h3>
			{ordered.length === 0 && (
				<p className="mt-2 text-sm">
					No trades on this day. You can still write the plan and finish the
					review.
				</p>
			)}
			<ul className="mt-3 space-y-7">
				{ordered.slice(0, shown).map((trade) => {
					const record = records.get(trade.id);
					return (
						<TradeInReview
							key={trade.id}
							trade={trade}
							record={record}
							review={review}
							currency={currency}
						>
							{isComplete ? (
								<FrozenTrade
									trade={trade}
									live={live.get(trade.id)}
									currency={currency}
								/>
							) : (
								<>
									<TradeReviewAnnotation tradeId={trade.id} />
									{record && <TradeMistakes trade={record} />}
								</>
							)}
						</TradeInReview>
					);
				})}
			</ul>
			{rest > 0 && (
				<Button
					variant="outline"
					className="mt-5"
					onClick={() => setShown(shown + PAGE_SIZE)}
				>
					{`Show ${plural(Math.min(rest, PAGE_SIZE), "more trade")}`}
				</Button>
			)}
		</section>
	);
}
