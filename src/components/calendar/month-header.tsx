import { Link } from "@tanstack/react-router";
import { format } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CalendarMonth } from "@/hooks/use-calendar-month";
import { useCurrency } from "@/hooks/use-currency";
import { useMoney } from "@/hooks/use-money";
import { totalOfDays, tradesOfDays } from "@/lib/calendar-days";
import type { ScopeSearch } from "@/lib/journal-search";
import { plural } from "@/lib/risk-rule-format";
import { formatResult } from "./calendar-money";

function MonthTotal({
	month,
	search,
}: {
	month: CalendarMonth;
	search: ScopeSearch;
}) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const { days, data } = month;
	const { netPnl, resultDays } = totalOfDays(data, days);
	if (!resultDays)
		return (
			<p className="text-sm text-muted-foreground">
				{month.isFiltered ? "No results match the filters" : "No results"}
			</p>
		);
	const result = formatResult(netPnl, currency, formatMoney);
	const length = `over ${plural(resultDays, "day")}`;
	return (
		<Link
			to="/trades"
			search={tradesOfDays(search, days[0], days[days.length - 1])}
			aria-label={`Month, net P&L ${result} ${length}. Open in Trades`}
			className="flex items-center rounded-sm text-sm text-muted-foreground tabular-nums underline-offset-4 hover:text-foreground hover:underline pointer-coarse:min-h-10"
		>
			{result}
			<span className="ml-1 hidden sm:inline">{length}</span>
		</Link>
	);
}

/** The month, its total, and the way to another month. */
export function MonthHeader({
	year,
	month,
	shown,
	search,
	onMonthChange,
	onToday,
}: {
	year: number;
	month: number;
	/** The month when it is loaded. */
	shown: CalendarMonth | undefined;
	search: ScopeSearch;
	onMonthChange: (year: number, month: number) => void;
	onToday: () => void;
}) {
	return (
		<div className="flex flex-wrap items-center gap-x-1 pb-1">
			<Button
				variant="ghost"
				size="icon"
				aria-label="Previous month"
				className="-ml-2"
				onClick={() => onMonthChange(year, month - 1)}
			>
				<ChevronLeft />
			</Button>
			<h2 className="text-sm font-medium">
				{format(new Date(year, month - 1, 1), "MMMM yyyy")}
			</h2>
			<Button
				variant="ghost"
				size="icon"
				aria-label="Next month"
				onClick={() => onMonthChange(year, month + 1)}
			>
				<ChevronRight />
			</Button>
			<Button variant="ghost" onClick={onToday}>
				Today
			</Button>
			<div className="ml-auto">
				{shown && <MonthTotal month={shown} search={search} />}
			</div>
		</div>
	);
}
