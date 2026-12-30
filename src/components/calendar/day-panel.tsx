import { Link } from "@tanstack/react-router";
import { format, parseISO } from "date-fns";
import type { Ref } from "react";
import { TraderNote } from "@/components/trader-note";
import { useCurrency } from "@/hooks/use-currency";
import { useClockOf } from "@/hooks/use-day-clock";
import { useMoney } from "@/hooks/use-money";
import { useTradeAccount } from "@/hooks/use-trade-account";
import {
	type CalendarDay,
	type CalendarTrade,
	daySummaryLabel,
	hasResult,
	type RuleBreak,
	tradesOfDays,
} from "@/lib/calendar-days";
import type { FormatMoney } from "@/lib/currency";
import type { ScopeSearch } from "@/lib/journal-search";
import { METRIC_TONE_CLASS, toneOf, UNAVAILABLE } from "@/lib/metric";
import { ReviewKind } from "@/lib/review";
import { RiskRuleKind, RuleOutcome } from "@/lib/risk-rule-evaluation";
import { RULE_LABEL } from "@/lib/risk-rule-format";
import { ruleLineOf } from "@/lib/rule-check-text";
import { TRADE_SIDE_LABEL, TRADE_STATUS_LABEL, TradeStatus } from "@/lib/trade";
import { timeText, toTradeListSearch } from "@/lib/trade-list";
import { traderNote } from "@/lib/trade-note";
import { type DayClock, isSameClock, tradingDay } from "@/lib/trading-day";
import { cn } from "@/lib/utils";
import { formatResult } from "./calendar-money";
import { DayCurve } from "./day-curve";

const TEXT_LINK =
	"rounded-sm text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline pointer-coarse:py-2.5";

const keyOf = (trade: CalendarTrade) =>
	`${trade.id}-${trade.isPartialExit ? "partial" : "trade"}`;

/** The list of the day holds each trade that closed or opened on it, but not one with only a partial exit. */
const linkToTrade = (trade: CalendarTrade, date: string, search: ScopeSearch) =>
	({
		to: "/trades/$tradeId",
		params: { tradeId: String(trade.id) },
		search: trade.isPartialExit
			? {}
			: toTradeListSearch(tradesOfDays(search, date, date)),
	}) as const;

function exitMark(trade: CalendarTrade) {
	if (trade.isPartialExit) return "Partial exit";
	return trade.isFinalExit ? "Last exit" : null;
}

function TradeAmount({ trade }: { trade: CalendarTrade }) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	if (trade.netPnl !== null)
		return (
			<span className={METRIC_TONE_CLASS[toneOf(trade.netPnl)]}>
				{formatResult(trade.netPnl, currency, formatMoney)}
			</span>
		);
	const isWaiting = trade.status && trade.status !== TradeStatus.Closed;
	return (
		<span className="text-muted-foreground">
			{isWaiting && trade.status
				? TRADE_STATUS_LABEL[trade.status]
				: UNAVAILABLE}
		</span>
	);
}

/** The trades of one day, in the order in which they count. */
export function DayTrades({
	trades,
	date,
	search,
}: {
	trades: CalendarTrade[];
	date: string;
	search: ScopeSearch;
}) {
	const clockOf = useClockOf();
	const accountOf = useTradeAccount();
	return (
		<ul className="-mx-2">
			{trades.map((trade) => (
				<li key={keyOf(trade)}>
					<Link
						{...linkToTrade(trade, date, search)}
						className="flex min-h-[35px] items-center gap-3 rounded-sm px-2 py-1 text-sm hover:bg-hover pointer-coarse:min-h-10"
					>
						<span className="w-10 shrink-0 text-faint tabular-nums">
							{timeText(trade.at, clockOf(trade))}
						</span>
						<span className="flex min-w-0 flex-1 flex-wrap gap-x-1.5">
							<span className="truncate">{trade.symbol}</span>
							<span className="text-muted-foreground">
								{TRADE_SIDE_LABEL[trade.side]}
							</span>
							{exitMark(trade) && (
								<span className="text-faint">{exitMark(trade)}</span>
							)}
							{accountOf && (
								<span className="basis-full truncate text-xs text-muted-foreground">
									{accountOf(trade)}
								</span>
							)}
						</span>
						<span className="shrink-0 tabular-nums">
							<TradeAmount trade={trade} />
						</span>
					</Link>
				</li>
			))}
		</ul>
	);
}

/** What the trader wrote about the trades of one day. */
export function DayNotes({
	trades,
	date,
	search,
}: {
	trades: CalendarTrade[];
	date: string;
	search: ScopeSearch;
}) {
	const clockOf = useClockOf();
	const accountOf = useTradeAccount();
	// A position can have two rows on one day: its entry and a partial exit.
	const noted = trades.filter(
		(trade, index) =>
			traderNote(trade.notes) &&
			trades.findIndex((other) => other.id === trade.id) === index,
	);
	if (!noted.length) return null;
	return (
		<section aria-label="Notes" className="mt-4 border-t pt-4">
			<h3 className="text-sm font-medium">Notes</h3>
			{noted.map((trade) => (
				<Link
					key={trade.id}
					{...linkToTrade(trade, date, search)}
					className="group mt-3 block rounded-sm text-sm"
				>
					<span className="text-xs text-muted-foreground">
						{[
							trade.symbol,
							timeText(trade.at, clockOf(trade)),
							accountOf?.(trade),
						]
							.filter(Boolean)
							.join(", ")}
					</span>
					<TraderNote className="mt-1">
						<span className="line-clamp-6 underline-offset-4 group-hover:underline">
							{traderNote(trade.notes)}
						</span>
					</TraderNote>
				</Link>
			))}
		</section>
	);
}

function breakText(
	{ kind, limit, actual }: RuleBreak,
	currency: string,
	formatMoney: FormatMoney,
) {
	if (kind === RiskRuleKind.Cooldown)
		return `${RULE_LABEL[kind]}: entry inside the ${limit} min wait`;
	return ruleLineOf(
		{
			kind,
			limit,
			actual,
			outcome: RuleOutcome.Violated,
			reason: null,
			until: null,
		},
		currency,
		"UTC",
		formatMoney,
	);
}

/** The rules that the day broke. Nothing when it broke none. */
export function DayRuleBreaks({ breaks }: { breaks: RuleBreak[] }) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const accountOf = useTradeAccount();
	if (!breaks.length) return null;
	const textOf = (item: RuleBreak) =>
		[accountOf?.(item), breakText(item, currency, formatMoney)]
			.filter(Boolean)
			.join(": ");
	return (
		<section aria-label="Rules broken" className="mt-4">
			<h3 className="text-sm font-medium">Rules broken</h3>
			<ul className="mt-1 space-y-1 text-sm text-muted-foreground">
				{breaks.map((item) => (
					<li
						key={`${item.portfolioId}-${item.kind}-v${item.version}-${item.dayKey}-${item.tradeId}`}
					>
						{item.tradeId ? (
							<Link
								to="/trades/$tradeId"
								params={{ tradeId: String(item.tradeId) }}
								className={TEXT_LINK}
							>
								{textOf(item)}
							</Link>
						) : (
							textOf(item)
						)}
					</li>
				))}
			</ul>
		</section>
	);
}

interface DayPanelProps {
	/** YYYY-MM-DD */
	date: string;
	day: CalendarDay | undefined;
	clock: DayClock;
	breaks: RuleBreak[];
	isToday: boolean;
	/** The filters of the page. The links to Trades keep them. */
	search: ScopeSearch;
	isFiltered: boolean;
	summaryRef?: Ref<HTMLDivElement>;
}

/** What happened on one day: the result, the line through the day, the trades, the broken rules and the notes. */
export function DayPanel({
	date,
	day,
	clock,
	breaks,
	isToday,
	search,
	isFiltered,
	summaryRef,
}: DayPanelProps) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const clockOf = useClockOf();
	const trades = [...(day?.trades ?? [])].sort(
		(a, b) => a.at.getTime() - b.at.getTime(),
	);
	// The line goes through one day. Accounts whose days end at different moments have no common one.
	const clocks = trades.map(clockOf);
	const curveClock = clocks.every((other) => isSameClock(other, clocks[0]))
		? clocks[0]
		: undefined;
	const isThisYear =
		date.slice(0, 4) === tradingDay(new Date(), clock).slice(0, 4);
	return (
		<section aria-label="Chosen day">
			<div ref={summaryRef} aria-live="polite" className="scroll-mb-24">
				<div className="flex items-baseline justify-between gap-3">
					<h2 className="text-sm font-medium">
						{format(
							parseISO(date),
							isThisYear ? "EEEE, MMM d" : "EEEE, MMM d, yyyy",
						)}
					</h2>
					<Link
						to="/reviews"
						search={{ kind: ReviewKind.Daily, day: date }}
						className={TEXT_LINK}
					>
						Review
					</Link>
				</div>
				{day && hasResult(day) && (
					<p
						className={cn(
							"mt-0.5 text-3xl font-medium tracking-[-0.02em] tabular-nums",
							isToday && METRIC_TONE_CLASS[toneOf(day.netPnl)],
						)}
					>
						{formatResult(day.netPnl, currency, formatMoney)}
					</p>
				)}
				<p className="text-xs text-muted-foreground">
					{day && daySummaryLabel(day)}
					{!day && (isFiltered ? "No trades match the filters" : "No trades")}
				</p>
			</div>
			{day && curveClock && (
				<DayCurve day={day} clock={curveClock} isToday={isToday} />
			)}
			{day && (
				<div className="mt-3">
					<DayTrades trades={trades} date={date} search={search} />
					{day.tradeCount > 0 && (
						<Link
							to="/trades"
							search={tradesOfDays(search, date, date)}
							className={cn(TEXT_LINK, "mt-1 inline-block")}
						>
							Open in Trades
						</Link>
					)}
				</div>
			)}
			<DayRuleBreaks breaks={breaks} />
			<DayNotes trades={trades} date={date} search={search} />
		</section>
	);
}
