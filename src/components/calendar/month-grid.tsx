import { Link } from "@tanstack/react-router";
import { type KeyboardEvent, useState } from "react";
import type { CalendarMonth } from "@/hooks/use-calendar-month";
import { useCurrency } from "@/hooks/use-currency";
import { useMoney } from "@/hooks/use-money";
import {
	hasSplitPosition,
	type MonthWeek,
	totalOfDays,
	tradesOfDays,
} from "@/lib/calendar-days";
import type { ScopeSearch } from "@/lib/journal-search";
import { rangeLabel } from "@/lib/period-strip";
import { tradingDay } from "@/lib/trading-day";
import { formatResult, formatWholeResult } from "./calendar-money";
import { MonthDay } from "./month-day";
import { MonthFrame } from "./month-frame";

function WeekTotal({
	week,
	month,
	search,
	today,
}: {
	week: MonthWeek;
	month: CalendarMonth;
	search: ScopeSearch;
	today: string;
}) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const { netPnl, resultDays } = totalOfDays(month.data, week.days);
	const from = week.days[0];
	const to = week.days[week.days.length - 1];
	if (!resultDays) return <div className="hidden @xl:block" />;
	return (
		<Link
			to="/trades"
			search={tradesOfDays(search, from, to)}
			aria-label={`Week, ${rangeLabel({ from, to }, today)}, net P&L ${formatResult(netPnl, currency, formatMoney)}. Open in Trades`}
			className="col-span-full flex items-center justify-end gap-2 rounded-sm px-[3px] pb-1.5 text-xs text-muted-foreground tabular-nums underline-offset-4 hover:text-foreground hover:underline @xl:col-span-1 @xl:items-end @xl:px-0 @xl:pb-2 @xl:text-sm pointer-coarse:min-h-11"
		>
			<span className="@xl:hidden">Week</span>
			{formatWholeResult(netPnl, currency, formatMoney)}
		</Link>
	);
}

/** The month as tiles. Arrow keys move between the days, and Enter opens one. */
export function MonthGrid({
	month,
	search,
	selectedDay,
	onSelect,
}: {
	month: CalendarMonth;
	search: ScopeSearch;
	selectedDay: string;
	onSelect: (day: string) => void;
}) {
	const [focusedDay, setFocusedDay] = useState("");
	const today = tradingDay(new Date(), month.clock);
	const shown = month.weeks.flatMap(({ cells }) =>
		cells.filter((day) => day !== null),
	);
	const largest = Math.max(
		0,
		...Object.values(month.data).map((day) => Math.abs(day.netPnl)),
	);
	const tabStop =
		[focusedDay, selectedDay].find((day) => shown.includes(day)) ?? shown[0];

	const move = (event: KeyboardEvent<HTMLButtonElement>, day: string) => {
		if (event.altKey || event.ctrlKey || event.metaKey) return;
		const steps: Record<string, number> = {
			ArrowLeft: -1,
			ArrowRight: 1,
			ArrowUp: -month.columns.length,
			ArrowDown: month.columns.length,
		};
		const step = steps[event.key];
		if (!step) return;
		event.preventDefault();
		const next = shown[shown.indexOf(day) + step];
		event.currentTarget.parentElement
			?.querySelector<HTMLElement>(`[data-day="${next}"]`)
			?.focus();
	};

	return (
		<div className="@container">
			<MonthFrame columns={month.columns}>
				{month.weeks.map((week) => [
					...week.cells.map((day, index) =>
						day ? (
							<MonthDay
								key={day}
								date={day}
								day={month.data[day]}
								largest={largest}
								isRuleBroken={!!month.ruleBreaks[day]}
								isSelected={day === selectedDay}
								isToday={day === today}
								isTabStop={day === tabStop}
								onSelect={onSelect}
								onFocus={setFocusedDay}
								onKeyDown={move}
							/>
						) : (
							<div key={`${week.days[0]}-${month.columns[index]}`} />
						),
					),
					<WeekTotal
						key={`${week.days[0]}-total`}
						week={week}
						month={month}
						search={search}
						today={today}
					/>,
				])}
			</MonthFrame>
			{hasSplitPosition(month.data) && (
				<p className="mt-3 text-xs text-muted-foreground">
					Each exit counts on its own day here. Trades counts a position once,
					on the day it closes.
				</p>
			)}
		</div>
	);
}
