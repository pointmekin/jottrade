import { Link } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { TradeMistakes } from "@/components/journal/trade-mistakes";
import { TradeReviewAnnotation } from "@/components/journal/trade-review-annotation";
import { Button } from "@/components/ui/button";
import type { Review } from "@/hooks/use-review-editor";
import { formatMoney } from "@/lib/currency";
import { toDayKey } from "@/lib/date";
import { METRIC_TONE_CLASS, toneOf } from "@/lib/metric";
import type { ReviewTradeSnapshot } from "@/lib/review";
import {
	changesSince,
	closedInReview,
	frozenTrades,
	resultInReview,
} from "@/lib/review-trades";
import { plural } from "@/lib/risk-rule-format";
import {
	TRADE_SIDE_LABEL,
	TRADE_STATUS_LABEL,
	type TradeSide,
	TradeStatus,
} from "@/lib/trade";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 20;
/** The value of an old form for "None". */
const NO_MISTAKE = "__none__";

/** "15:25", and "Dec 21, 15:25" when the trade opened on another day. */
function openedText(entryDate: string, { window }: Review) {
	const date = new Date(entryDate);
	const timeZone = window.timezoneSnapshot;
	const isSameDay = toDayKey(date, timeZone) === window.periodStart;
	return new Intl.DateTimeFormat("en-US", {
		timeZone,
		hour: "2-digit",
		minute: "2-digit",
		hourCycle: "h23",
		...(isSameDay ? {} : { month: "short", day: "numeric" }),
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
	review,
	currency,
	children,
}: {
	trade: ReviewTradeSnapshot;
	review: Review;
	currency: string;
	children: ReactNode;
}) {
	const result = resultInReview(trade);
	const side = TRADE_SIDE_LABEL[trade.side as TradeSide];
	const facts = `${side}, ${openedText(trade.entryDate, review)}`;
	const isPartial = result !== null && !closedInReview(trade);
	return (
		<li aria-label={`${trade.symbol} ${facts}`} className="space-y-2">
			<div className="flex min-h-6 items-baseline justify-between gap-3">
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
			{children}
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
	const mistake = trade.mistake === NO_MISTAKE ? null : trade.mistake;
	return (
		<>
			{trade.notes && (
				<p className="text-base break-words whitespace-pre-wrap text-pen">
					{trade.notes}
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
