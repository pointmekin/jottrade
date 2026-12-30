import { format, parseISO } from "date-fns";
import { Flag } from "lucide-react";
import type { KeyboardEvent } from "react";
import { useCurrency } from "@/hooks/use-currency";
import { useMoney } from "@/hooks/use-money";
import {
	type CalendarDay,
	dayActivityLabel,
	daySummaryLabel,
	hasResult,
	tintPercent,
} from "@/lib/calendar-days";
import type { FormatMoney } from "@/lib/currency";
import { MetricTone, toneOf, UNAVAILABLE } from "@/lib/metric";
import { TRADE_STATUS_LABEL, TradeStatus } from "@/lib/trade";
import { cn } from "@/lib/utils";
import {
	formatCompactResult,
	formatResult,
	formatWholeResult,
} from "./calendar-money";

const TINT_COLOR = {
	[MetricTone.Positive]: "var(--success)",
	[MetricTone.Negative]: "var(--destructive)",
};

function tintOf(day: CalendarDay | undefined, largest: number | null) {
	if (!day || !hasResult(day)) return undefined;
	const tone = toneOf(day.netPnl);
	if (tone === MetricTone.Neutral) return undefined;
	return `color-mix(in srgb, ${TINT_COLOR[tone]} ${tintPercent(day.netPnl, largest)}%, var(--background))`;
}

/** For a day with trades and no result: "Open", "Pending", or a dash for a close without a P&L. */
function stateOf(day: CalendarDay) {
	const waiting = day.trades.find(
		(trade) => trade.status && trade.status !== TradeStatus.Closed,
	);
	return waiting?.status ? TRADE_STATUS_LABEL[waiting.status] : UNAVAILABLE;
}

const resultText = (
	day: CalendarDay,
	currency: string,
	formatMoney: FormatMoney,
) =>
	hasResult(day)
		? formatResult(day.netPnl, currency, formatMoney)
		: "no result";

function labelOf(
	day: CalendarDay | undefined,
	currency: string,
	formatMoney: FormatMoney,
) {
	if (!day) return "no trades";
	const name = hasResult(day) ? "net P&L " : "";
	return `${dayActivityLabel(day)}, ${name}${resultText(day, currency, formatMoney)}`;
}

export interface MonthDayProps {
	date: string;
	day: CalendarDay | undefined;
	/** The size of the largest result of the month. */
	largest: number;
	isRuleBroken: boolean;
	isSelected: boolean;
	isToday: boolean;
	isTabStop: boolean;
	onSelect: (date: string) => void;
	onFocus: (date: string) => void;
	onKeyDown: (event: KeyboardEvent<HTMLButtonElement>, date: string) => void;
}

/** One day of the month: the date, the result and a tint. */
export function MonthDay({
	date,
	day,
	largest,
	isRuleBroken,
	isSelected,
	isToday,
	isTabStop,
	onSelect,
	onFocus,
	onKeyDown,
}: MonthDayProps) {
	const currency = useCurrency();
	const { formatMoney, isHidden } = useMoney();
	return (
		<button
			type="button"
			data-day={date}
			tabIndex={isTabStop ? 0 : -1}
			aria-pressed={isSelected}
			aria-current={isToday ? "date" : undefined}
			aria-label={`${format(parseISO(date), "EEEE, MMMM d, yyyy")}, ${labelOf(day, currency, formatMoney)}${isRuleBroken ? ", rule broken" : ""}`}
			title={
				day &&
				`${daySummaryLabel(day)}, ${resultText(day, currency, formatMoney)}`
			}
			style={{ background: tintOf(day, isHidden ? null : largest) }}
			className={cn(
				"flex min-h-12 min-w-0 flex-col justify-between rounded-md p-[3px] @min-[22rem]:p-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background @xl:min-h-16 @xl:p-2 @3xl:min-h-28",
				day && "bg-secondary",
				isSelected
					? "inset-ring-[1.5px] inset-ring-muted-foreground"
					: "hover:inset-ring hover:inset-ring-edge",
			)}
			onClick={() => onSelect(date)}
			onFocus={() => onFocus(date)}
			onKeyDown={(event) => onKeyDown(event, date)}
		>
			<span className="flex items-center justify-between text-xs">
				<span className={isToday ? "font-medium" : "text-muted-foreground"}>
					{Number(date.slice(8))}
				</span>
				{isRuleBroken && (
					<Flag
						aria-hidden
						strokeWidth={1.5}
						className="size-3 text-muted-foreground @xl:size-3.5"
					/>
				)}
			</span>
			{day && (
				<span
					className={cn(
						"block truncate text-[11px] leading-4 tracking-[-0.03em] tabular-nums @xl:text-sm @xl:tracking-normal",
						// "Pending" needs the padding of the cell when seven days share 320px.
						!hasResult(day) && "-mx-[3px] @xl:mx-0",
					)}
				>
					{hasResult(day) ? (
						<>
							<span className="@xl:hidden">
								{isHidden
									? formatResult(day.netPnl, currency, formatMoney)
									: formatCompactResult(day.netPnl)}
							</span>
							<span className="hidden @xl:inline">
								{formatWholeResult(day.netPnl, currency, formatMoney)}
							</span>
						</>
					) : (
						<span className="text-muted-foreground">{stateOf(day)}</span>
					)}
				</span>
			)}
		</button>
	);
}
