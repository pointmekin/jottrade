import { Link } from "@tanstack/react-router";
import { TraderNote } from "@/components/trader-note";
import { useMoney } from "@/hooks/use-money";
import type { Review } from "@/hooks/use-review-editor";
import { ACCOUNT_ENTRY_LABEL } from "@/lib/account-entry";
import { formatInstrumentPrice } from "@/lib/instrument-price";
import { formatEntryDate } from "@/lib/journal-format";
import { formatQuantity } from "@/lib/position";
import type { ReviewCashFlowSnapshot, ReviewTradeSnapshot } from "@/lib/review";
import { frozenTrades, unitOfReviewTrade } from "@/lib/review-trades";
import { plural } from "@/lib/risk-rule-format";
import { TRADE_SIDE_LABEL, type TradeSide } from "@/lib/trade";
import { traderNote } from "@/lib/trade-note";
import { ReviewSourceFills } from "./review-source-fills";

const text = (value: unknown) => (typeof value === "string" ? value : null);

/** The size and prices that the review counted. An old review can have fewer of them. */
function factsText(trade: ReviewTradeSnapshot) {
	const { symbol, side, executionFacts } = trade;
	const facts = executionFacts?.execution ?? {};
	const quantity = text(facts.quantity);
	const entry = text(facts.entryPrice);
	const exit = text(facts.exitPrice);
	const unit = unitOfReviewTrade(trade);
	return [
		TRADE_SIDE_LABEL[side as TradeSide],
		quantity && `${formatQuantity(Number(quantity))} ${unit}`,
		entry && `entry ${formatInstrumentPrice(entry, symbol)}`,
		exit && `exit ${formatInstrumentPrice(exit, symbol)}`,
	]
		.filter(Boolean)
		.join(", ");
}

function SourceTrade({
	trade,
	currency,
}: {
	trade: ReviewTradeSnapshot;
	currency: string;
}) {
	const { formatMoney } = useMoney();
	return (
		<li className="space-y-0.5 py-2">
			<div className="flex items-baseline justify-between gap-3">
				<Link
					to="/trades/$tradeId"
					params={{ tradeId: String(trade.id) }}
					className="inline-flex items-center underline underline-offset-4 pointer-coarse:min-h-11"
				>
					{trade.symbol}
				</Link>
				{trade.netPnl !== null && (
					<span>
						{formatMoney(Number(trade.netPnl), currency, { signed: true })}
					</span>
				)}
			</div>
			<p className="text-muted-foreground">{factsText(trade)}</p>
			{trade.fills && (
				<ReviewSourceFills
					unit={unitOfReviewTrade(trade)}
					fills={trade.fills}
					currency={currency}
				/>
			)}
			{traderNote(trade.notes) && (
				<TraderNote label="Your note" className="mt-2 mb-1">
					{traderNote(trade.notes)}
				</TraderNote>
			)}
		</li>
	);
}

function SourceFlow({
	flow,
	currency,
	timeZone,
}: {
	flow: ReviewCashFlowSnapshot;
	currency: string;
	timeZone: string;
}) {
	const { formatMoney } = useMoney();
	return (
		<li className="py-2">
			<div className="flex items-baseline justify-between gap-3">
				<span>{ACCOUNT_ENTRY_LABEL[flow.kind]}</span>
				<span>
					{formatMoney(Number(flow.amount), currency, { signed: true })}
				</span>
			</div>
			<p className="text-muted-foreground">
				{formatEntryDate(flow.occurredAt, timeZone)}
			</p>
			{flow.note && (
				<TraderNote label="Your note" className="mt-2 mb-1">
					{flow.note}
				</TraderNote>
			)}
		</li>
	);
}

/** The records behind the numbers, with how many there are before it opens. */
export function ReviewSources({
	review,
	isComplete,
}: {
	review: Review;
	isComplete: boolean;
}) {
	const trades = isComplete
		? frozenTrades(review.tradeLinks)
		: review.sources.trades;
	const flows = isComplete
		? review.flowLinks
				.filter((link) => link.includedInSnapshot)
				.map((link) => link.snapshot)
		: review.sources.flows;
	const currency = isComplete ? review.currency : review.liveCurrency;
	const counts = [
		trades.length > 0 && plural(trades.length, "trade"),
		flows.length > 0 &&
			plural(flows.length, "account entry", "account entries"),
	].filter(Boolean);
	if (counts.length === 0) return null;
	return (
		<details className="text-sm">
			<summary className="cursor-pointer text-muted-foreground hover:text-foreground">
				{`What these numbers count: ${counts.join(" and ")}`}
			</summary>
			<ul
				aria-label="Source records"
				className="mt-2 divide-y divide-edge border-t border-edge"
			>
				{trades.map((trade) => (
					<SourceTrade key={trade.id} trade={trade} currency={currency} />
				))}
				{flows.map((flow) => (
					<SourceFlow
						key={`flow-${flow.id}`}
						flow={flow}
						currency={currency}
						timeZone={review.window.timezoneSnapshot}
					/>
				))}
			</ul>
		</details>
	);
}
