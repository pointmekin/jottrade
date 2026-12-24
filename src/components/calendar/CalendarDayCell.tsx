import { Link } from "@tanstack/react-router";
import { format, parseISO } from "date-fns";
import { useCurrency } from "@/hooks/use-currency";
import { type CalendarDay, dayActivityLabel } from "@/lib/calendar-days";
import { formatMoney } from "@/lib/currency";
import { ReviewKind } from "@/lib/review";

interface CalendarDayCellProps {
	date: string; // YYYY-MM-DD
	day: CalendarDay | undefined;
	isCurrentMonth: boolean;
	onClick?: (date: string) => void;
}

function formatCompactMoney(value: number, currency: string) {
	try {
		return new Intl.NumberFormat("en-US", {
			style: "currency",
			currency,
			currencyDisplay: "narrowSymbol",
			notation: "compact",
			maximumFractionDigits: Math.abs(value) >= 1000 ? 1 : 0,
			signDisplay: "always",
		}).format(value);
	} catch {
		return formatMoney(value, currency, {
			signed: true,
			maximumFractionDigits: 0,
		});
	}
}

export function CalendarDayCell({
	date,
	day,
	isCurrentMonth,
	onClick,
}: CalendarDayCellProps) {
	const currency = useCurrency();
	const dayNum = parseInt(date.slice(8, 10), 10);
	const hasTrades = !!day && day.trades.length > 0;
	const isProfit = hasTrades && day.netPnl > 0;
	const isLoss = hasTrades && day.netPnl < 0;
	const fullPnlLabel = hasTrades
		? formatMoney(day.netPnl, currency, {
				signed: true,
				maximumFractionDigits: 0,
			})
		: null;
	const accessibleDate = format(parseISO(date), "EEEE, MMMM d, yyyy");

	const cellClassName = `min-h-11 min-w-0 border-b border-r border-border p-1 text-left transition-colors sm:min-h-[88px] sm:p-2
		${isCurrentMonth || isProfit || isLoss ? "" : "bg-side"}
		${isProfit ? "bg-success/10 hover:bg-success/15" : ""}
		${isLoss ? "bg-destructive/10 hover:bg-destructive/15" : ""}
		${hasTrades ? "cursor-pointer" : "hover:bg-hover"}
	`;

	const dayNumber = (
		<p
			className={`text-xs leading-tight ${isCurrentMonth ? "text-muted-foreground" : "text-faint"}`}
		>
			{dayNum}
		</p>
	);

	if (!hasTrades) {
		return (
			<Link
				to="/reviews"
				search={{ kind: ReviewKind.Daily, day: date }}
				aria-label={`Review ${accessibleDate}`}
				className={`block ${cellClassName}`}
			>
				{dayNumber}
			</Link>
		);
	}

	return (
		<button
			type="button"
			className={`w-full ${cellClassName}`}
			aria-label={`${accessibleDate}, ${dayActivityLabel(day)}, net P&L ${fullPnlLabel}`}
			onClick={() => onClick?.(date)}
		>
			{dayNumber}
			<div className="min-w-0">
				<p
					className="truncate text-xs leading-tight"
					title={fullPnlLabel ?? undefined}
				>
					<span className="sm:hidden">
						{formatCompactMoney(day.netPnl, currency)}
					</span>
					<span className="hidden sm:inline">{fullPnlLabel}</span>
				</p>
				<p className="mt-1 hidden truncate text-xs text-muted-foreground sm:block">
					{dayActivityLabel(day)}
				</p>
			</div>
		</button>
	);
}
