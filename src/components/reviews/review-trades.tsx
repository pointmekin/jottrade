import { Link } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { type ReactNode, useState } from "react";
import { MistakeMeanings } from "@/components/journal/mistake-meanings";
import { TradeChart } from "@/components/journal/trade-chart";
import { TradeMistakes } from "@/components/journal/trade-mistakes";
import { TradeReviewAnnotation } from "@/components/journal/trade-review-annotation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Review } from "@/hooks/use-review-editor";
import { formatMoney } from "@/lib/currency";
import { toDayKey } from "@/lib/date";
import { formatInstrumentPrice } from "@/lib/instrument-price";
import { METRIC_TONE_CLASS, toneOf } from "@/lib/metric";
import { ChartSize, LEVEL_NAME } from "@/lib/price-chart";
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
import { PriceLevelKind, priceLevels } from "@/lib/trade-story";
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

const PRICE_ORDER: PriceLevelKind[] = [
	PriceLevelKind.Entry,
	PriceLevelKind.Exit,
	PriceLevelKind.Stop,
	PriceLevelKind.MovedStop,
	PriceLevelKind.Target,
];

/** The prices of the lines on the chart, in one order for every trade. */
function Prices({ trade }: { trade: Trade }) {
	const levels = priceLevels(trade);
	return (
		<dl
			aria-label="Prices"
			className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm"
		>
			{PRICE_ORDER.flatMap((kind) => {
				const level = levels.find((one) => one.kinds.includes(kind));
				if (!level) return [];
				return (
					<div key={kind} className="min-w-0">
						<dt className="text-muted-foreground">{LEVEL_NAME[kind]}</dt>
						<dd>{formatInstrumentPrice(level.text, trade.symbol)}</dd>
					</div>
				);
			})}
		</dl>
	);
}

function TradeInReview({
	trade,
	record,
	review,
	currency,
	isComplete,
	children,
}: {
	trade: ReviewTradeSnapshot;
	/** The trade as the journal has it now. It can be gone after the review. */
	record: (Trade & { portfolioId: number }) | undefined;
	review: Review;
	currency: string;
	/** The badge of the finished review already counts for each trade. */
	isComplete: boolean;
	children: ReactNode;
}) {
	const result = resultInReview(trade);
	const side = TRADE_SIDE_LABEL[trade.side as TradeSide];
	const facts = `${side}, ${openedText(trade.entryDate, review)}`;
	const isPartial = result !== null && !closedInReview(trade);
	return (
		<li
			aria-label={`${trade.symbol} ${facts}`}
			className="@container space-y-3 rounded-lg border border-edge bg-card p-4"
		>
			<div className="flex min-h-6 items-baseline justify-between gap-3">
				<p className="min-w-0 break-words">
					<Link
						to="/trades/$tradeId"
						params={{ tradeId: String(trade.id) }}
						className="mr-2 inline-flex items-center text-base font-medium underline underline-offset-4 pointer-coarse:min-h-9"
					>
						{trade.symbol}
					</Link>
					<span className="text-muted-foreground">
						{facts}
						{isPartial && ", partly closed"}
					</span>
					{record?.reviewedAt && !isComplete && (
						<Badge variant="success" className="ml-2 align-middle">
							<Check aria-hidden className="size-3" />
							Reviewed
						</Badge>
					)}
				</p>
				{result === null ? (
					<span className="shrink-0 text-muted-foreground">
						{stateText(trade)}
					</span>
				) : (
					<span
						className={cn(
							"shrink-0 text-lg font-medium",
							METRIC_TONE_CLASS[toneOf(result)],
						)}
					>
						{formatMoney(result, currency, { signed: true })}
					</span>
				)}
			</div>
			<div className="grid gap-x-5 gap-y-3 @[40rem]:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
				{record && (
					<div className="space-y-2">
						<TradeChart trade={record} size={ChartSize.Small} />
						<Prices trade={record} />
					</div>
				)}
				<div className="min-w-0 space-y-4">{children}</div>
			</div>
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
	const note = traderNote(trade.notes);
	return (
		<>
			<dl className="space-y-3">
				<div>
					<dt className="text-sm font-medium">Your note</dt>
					{note ? (
						<dd className="text-base break-words whitespace-pre-wrap text-pen">
							{note}
						</dd>
					) : (
						<dd className="text-sm text-muted-foreground">No note</dd>
					)}
				</div>
				<div>
					<dt className="text-sm font-medium">Mistake</dt>
					<dd className="text-sm text-muted-foreground">
						{mistake || "None chosen"}
					</dd>
				</div>
			</dl>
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
	if (ordered.length === 0) return null;
	return (
		<section aria-label="Your trades" className="space-y-3">
			<div className="space-y-0.5 px-1 pt-2">
				<h3 className="text-lg font-medium">Your trades</h3>
				{!isComplete && (
					<p className="text-sm text-pretty text-muted-foreground">
						Write what you saw and did. The page of the trade shows the same
						note. If you made a mistake, choose the main one: Insights shows
						what each mistake costs you.
					</p>
				)}
				{!isComplete && <MistakeMeanings />}
			</div>
			<ul className="space-y-3">
				{ordered.slice(0, shown).map((trade) => {
					const record = records.get(trade.id);
					return (
						<TradeInReview
							key={trade.id}
							trade={trade}
							record={record}
							review={review}
							currency={currency}
							isComplete={isComplete}
						>
							{isComplete ? (
								<FrozenTrade
									trade={trade}
									live={live.get(trade.id)}
									currency={currency}
								/>
							) : (
								<>
									<TradeReviewAnnotation tradeId={trade.id} hasReview={false} />
									{record && <TradeMistakes trade={record} hasHint={false} />}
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
