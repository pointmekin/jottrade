import { useQuery } from "@tanstack/react-query";
import { useReviewPreferences } from "@/components/reviews/review-preferences";
import { useAccounts } from "@/hooks/use-accounts";
import { useDayClock } from "@/hooks/use-day-clock";
import { isTradeAttributeFiltered } from "@/lib/analysis-scope";
import {
	type CalendarDay,
	dayOfWeek,
	isWeekend,
	monthColumns,
	monthDays,
	monthWeeks,
	type RuleBreaks,
} from "@/lib/calendar-days";
import { nextDayKey } from "@/lib/date";
import { type ScopeSearch, toTradeQuery } from "@/lib/journal-search";
import { QueryKey } from "@/lib/query-keys";
import { type DayClock, tradingDayStart } from "@/lib/trading-day";
import {
	getCalendarData,
	getCalendarRuleBreaks,
	getHasWeekendTrades,
} from "@/server/calendarActions";

const NO_DAYS: Record<string, CalendarDay> = {};
const NO_BREAKS: RuleBreaks = {};
const MONDAY = 1;

/** From the first trading day of the month to the first of the next. The end is not in it. */
const monthInstants = (days: string[], clock: DayClock) => ({
	from: tradingDayStart(days[0], clock).toISOString(),
	to: tradingDayStart(nextDayKey(days[days.length - 1]), clock).toISOString(),
});

/** One month of the active account: the weeks, the days with trades and the broken rules. */
export function useCalendarMonth(
	search: ScopeSearch,
	year: number,
	month: number,
) {
	const { activeAccount } = useAccounts();
	const preferences = useReviewPreferences();
	const portfolioId = activeAccount?.id;
	const clock = useDayClock();
	const dates = monthDays(year, month);
	const input = {
		// The month decides the days here, so the period of the other pages does not cut it.
		...toTradeQuery(search, { from: null, to: null }, clock),
		year,
		month,
		...clock,
		...monthInstants(dates, clock),
		portfolioId: portfolioId as number,
	};
	const enabled = portfolioId !== undefined;
	const days = useQuery({
		queryKey: [QueryKey.Calendar, input],
		queryFn: () => getCalendarData({ data: input }),
		enabled,
	});
	const breaks = useQuery({
		queryKey: [QueryKey.CalendarRuleBreaks, input],
		queryFn: () => getCalendarRuleBreaks({ data: input }),
		enabled,
	});
	const weekend = useQuery({
		queryKey: [QueryKey.CalendarWeekend, portfolioId, clock],
		queryFn: () =>
			getHasWeekendTrades({
				data: { portfolioId: portfolioId as number, ...clock },
			}),
		enabled,
	});

	const data = days.data ?? NO_DAYS;
	const ruleBreaks = breaks.data ?? NO_BREAKS;
	// Without the answer, show the weekend: a hidden day could hide a result.
	const hasWeekend =
		(weekend.data ?? true) ||
		[...Object.keys(data), ...Object.keys(ruleBreaks)].some((day) =>
			isWeekend(dayOfWeek(day)),
		);
	const weekStartsOn = preferences.data?.weekStartsOn ?? MONDAY;
	const columns = monthColumns(weekStartsOn, hasWeekend);
	return {
		clock,
		data,
		ruleBreaks,
		columns,
		days: dates,
		weeks: monthWeeks(year, month, weekStartsOn, columns),
		isFiltered: isTradeAttributeFiltered(input),
		isLoading:
			days.isPending ||
			(enabled && (weekend.isPending || preferences.isPending)),
		isError: days.isError,
		retry: () => days.refetch(),
		isRulesError: breaks.isError,
		retryRules: () => breaks.refetch(),
	};
}

export type CalendarMonth = ReturnType<typeof useCalendarMonth>;
