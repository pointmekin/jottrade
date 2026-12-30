import { Command } from "cmdk";
import { List } from "lucide-react";
import type { ComponentProps } from "react";
import { useCurrency } from "@/hooks/use-currency";
import { useClockOf } from "@/hooks/use-day-clock";
import { useMoney } from "@/hooks/use-money";
import { useTradeAccount } from "@/hooks/use-trade-account";
import type { FoundSymbol, FoundTrade } from "@/lib/find-trades";
import { dayText } from "@/lib/insight-text";
import { formatInstrumentPrice } from "@/lib/instrument-price";
import { METRIC_TONE_CLASS, toneOf } from "@/lib/metric";
import { TRADE_SIDE_LABEL, TRADE_STATUS_LABEL, TradeStatus } from "@/lib/trade";
import { compactDate, timeText } from "@/lib/trade-list";
import { isSameDate } from "@/lib/trade-time";
import type { DayClock } from "@/lib/trading-day";
import { cn } from "@/lib/utils";

const LEAD_CLASS = "shrink-0 tabular-nums sm:w-20";

export function FindRow({
	className,
	...props
}: ComponentProps<typeof Command.Item>) {
	return (
		<Command.Item
			className={cn(
				"flex min-h-[34px] cursor-default items-center gap-x-2.5 px-4 py-1.5 text-sm select-none pointer-coarse:min-h-11",
				"data-[selected=true]:bg-accent data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50",
				className,
			)}
			{...props}
		/>
	);
}

function openSince({ entryDate, symbol, open }: FoundTrade, clock: DayClock) {
	const date = new Date(entryDate);
	const time = timeText(date, clock);
	const since = isSameDate(date, new Date(), clock.timeZone)
		? time
		: `${compactDate(date, clock)}, ${time}`;
	const price = open?.price
		? `, now ${formatInstrumentPrice(open.price, symbol)}`
		: "";
	return `Open since ${since}${price}`;
}

function TradeLead({ trade }: { trade: FoundTrade }) {
	const clock = useClockOf()(trade);
	if (trade.status === TradeStatus.Open)
		return (
			<span className={cn(LEAD_CLASS, "flex items-center gap-1.5")}>
				<span className="size-1.5 rounded-full bg-success" />
				Open
			</span>
		);
	return (
		<span className={cn(LEAD_CLASS, "text-faint")}>
			{dayText(new Date(trade.exitDate ?? trade.entryDate), clock)}
		</span>
	);
}

/** The trader's own words are pen; what JotTrade says is ink. */
function TradeContext({ trade }: { trade: FoundTrade }) {
	const clock = useClockOf()(trade);
	const { context } = trade;
	const isOpen = trade.status === TradeStatus.Open;
	const className =
		"min-w-0 flex-1 truncate max-sm:order-last max-sm:basis-full max-sm:empty:hidden";
	if (isOpen && !context?.isMatch)
		return (
			<span className={cn(className, "text-muted-foreground")}>
				{openSince(trade, clock)}
			</span>
		);
	return (
		<span
			className={cn(
				className,
				context?.isNote ? "text-pen" : "text-muted-foreground",
			)}
		>
			{context?.text}
		</span>
	);
}

function TradeResult({ trade }: { trade: FoundTrade }) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const stored =
		trade.status === TradeStatus.Open
			? trade.open?.floatingResult
			: trade.netPnl;
	const result = stored ? Number(stored) : null;
	if (result === null)
		return trade.status && trade.status !== TradeStatus.Open ? (
			<span className="text-muted-foreground">
				{TRADE_STATUS_LABEL[trade.status]}
			</span>
		) : null;
	return (
		<span
			className={cn(
				"min-w-20 text-right tabular-nums",
				METRIC_TONE_CLASS[toneOf(result)],
			)}
		>
			{formatMoney(result, currency, { signed: true })}
		</span>
	);
}

const formatR = (value: number) =>
	`${value < 0 ? "" : "+"}${value.toFixed(1)}R`;

export function TradeRow({
	trade,
	...props
}: { trade: FoundTrade } & ComponentProps<typeof FindRow>) {
	const accountOf = useTradeAccount();
	return (
		<FindRow {...props} className="max-sm:flex-wrap">
			<TradeLead trade={trade} />
			<span className="min-w-0 truncate font-medium sm:max-w-40">
				{trade.symbol}
			</span>
			<span className="shrink-0 text-muted-foreground">
				{TRADE_SIDE_LABEL[trade.side]}
			</span>
			{accountOf && (
				<span className="max-w-36 min-w-0 shrink-0 truncate text-xs text-muted-foreground max-sm:order-last max-sm:max-w-none max-sm:basis-full">
					{accountOf(trade)}
				</span>
			)}
			<TradeContext trade={trade} />
			<span className="flex shrink-0 gap-2.5 max-sm:ml-auto">
				{trade.realizedR !== null && (
					<span className="text-right text-muted-foreground tabular-nums">
						{formatR(trade.realizedR)}
					</span>
				)}
				<TradeResult trade={trade} />
			</span>
		</FindRow>
	);
}

export function SymbolRow({
	found: { symbol, count },
	...props
}: { found: FoundSymbol } & ComponentProps<typeof FindRow>) {
	return (
		<FindRow {...props}>
			<span className={LEAD_CLASS}>
				<List className="size-4 text-faint" strokeWidth={1.5} />
			</span>
			<span className="min-w-0 truncate">
				{count === 1
					? `The only ${symbol} trade`
					: `All ${count} ${symbol} trades`}
			</span>
		</FindRow>
	);
}
