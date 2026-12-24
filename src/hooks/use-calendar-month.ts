import { useQuery } from "@tanstack/react-query";
import { useReviewPreferences } from "@/components/reviews/review-preferences";
import { useAccounts } from "@/hooks/use-accounts";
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
import { type ScopeSearch, toTradeQuery } from "@/lib/journal-search";
import { QueryKey } from "@/lib/query-keys";
import {
	getCalendarData,
	getCalendarRuleBreaks,
	getHasWeekendTrades,
} from "@/server/calendarActions";

const NO_DAYS: Record<string, CalendarDay> = {};
const NO_BREAKS: RuleBreaks = {};
const MONDAY = 1;

/** One month of the active account: the weeks, the days with trades and the broken rules. */
export function useCalendarMonth(
	search: ScopeSearch,
	year: number,
	month: number,
) {
	const { activeAccount } = useAccounts();
	const preferences = useReviewPreferences();
	const portfolioId = activeAccount?.id;
	const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
	const input = {
		// The month decides the days here, so the period of the other pages does not cut it.
		...toTradeQuery(search, { from: null, to: null }),
		year,
		month,
		timeZone,
		from: new Date(year, month - 1, 1).toISOString(),
		to: new Date(year, month, 1).toISOString(),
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
		queryKey: [QueryKey.CalendarWeekend, portfolioId, timeZone],
		queryFn: () =>
			getHasWeekendTrades({
				data: { portfolioId: portfolioId as number, timeZone },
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
		timeZone,
		data,
		ruleBreaks,
		columns,
		days: monthDays(year, month),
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
