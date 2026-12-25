import { useQuery } from "@tanstack/react-query";
import { useReviewPreferences } from "@/components/reviews/review-preferences";
import { useAccounts } from "@/hooks/use-accounts";
import { useDayClock } from "@/hooks/use-day-clock";
import { groupWeekStart } from "@/lib/account-group";
import { type AccountScope, isAccountGroup } from "@/lib/account-scope";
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
import { type ScopeSearch, toFilterQuery } from "@/lib/journal-search";
import { QueryKey } from "@/lib/query-keys";
import { clockOf, type DayClock, tradingDayStart } from "@/lib/trading-day";
import {
	getCalendarData,
	getCalendarRuleBreaks,
	getHasWeekendTrades,
} from "@/server/calendarActions";

const NO_DAYS: Record<string, CalendarDay> = {};
const NO_BREAKS: RuleBreaks = {};
const MONDAY = 1;

/** From the first trading day of the month to the first of the next. The end is not in it. */
const monthBounds = (
	days: string[],
	clock: DayClock,
	portfolioId: AccountScope | undefined,
) => {
	const [from] = days;
	const to = nextDayKey(days[days.length - 1]);
	return isAccountGroup(portfolioId)
		? { from, to }
		: {
				from: tradingDayStart(from, clock).toISOString(),
				to: tradingDayStart(to, clock).toISOString(),
			};
};

/** One month of the active account, or of all accounts: the weeks, the days with trades and the broken rules. */
export function useCalendarMonth(
	search: ScopeSearch,
	year: number,
	month: number,
) {
	const { scopeId: portfolioId, group } = useAccounts();
	const preferences = useReviewPreferences();
	const clock = useDayClock();
	const dates = monthDays(year, month);
	const input = {
		// The month decides the days here, so the period of the other pages does not cut it.
		...toFilterQuery(search, clock, portfolioId),
		year,
		month,
		...monthBounds(dates, clock, portfolioId),
		portfolioId: portfolioId as AccountScope,
	};
	const enabled = portfolioId !== undefined;
	const weekendClock = clockOf(input);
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
		queryKey: [QueryKey.CalendarWeekend, input.portfolioId, weekendClock],
		queryFn: () =>
			getHasWeekendTrades({
				data: { portfolioId: input.portfolioId, ...weekendClock },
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
	const weekStartsOn = group
		? groupWeekStart(group.accounts)
		: (preferences.data?.weekStartsOn ?? MONDAY);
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
			(enabled && (weekend.isPending || (!group && preferences.isPending))),
		isError: days.isError,
		retry: () => days.refetch(),
		isRulesError: breaks.isError,
		retryRules: () => breaks.refetch(),
	};
}

export type CalendarMonth = ReturnType<typeof useCalendarMonth>;
