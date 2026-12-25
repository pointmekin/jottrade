import {
	createFileRoute,
	retainSearchParams,
	useNavigate,
	useSearch,
} from "@tanstack/react-router";
import { CalendarDays } from "lucide-react";
import { useRef } from "react";
import { z } from "zod";
import { AppPageHeader } from "@/components/app-page-header";
import { DayPanel } from "@/components/calendar/day-panel";
import { MonthGrid } from "@/components/calendar/month-grid";
import { MonthHeader } from "@/components/calendar/month-header";
import { MonthSkeleton } from "@/components/calendar/month-skeleton";
import { FilterBar, type JournalFilters } from "@/components/journal/FilterBar";
import { FilterChips } from "@/components/journal/filter-chips";
import { FirstTradeEmptyState } from "@/components/onboarding/first-trade-empty-state";
import { MonthStrip } from "@/components/period/month-strip";
import { Button } from "@/components/ui/button";
import { useCalendarMonth } from "@/hooks/use-calendar-month";
import { useOnboarding } from "@/hooks/use-onboarding";
import { defaultDay } from "@/lib/calendar-days";
import { toDayKey } from "@/lib/date";
import { SCOPE_SEARCH_KEYS, scopeSearchSchema } from "@/lib/journal-search";
import { pageTitle } from "@/lib/page-title";
import { reviewDaySchema } from "@/lib/review-period";

const calendarSearchSchema = scopeSearchSchema.extend({
	year: z.number().default(() => new Date().getFullYear()),
	month: z.number().default(() => new Date().getMonth() + 1),
	/** The chosen day. Without it, or when it is in another month, the page chooses one. */
	day: reviewDaySchema.optional().catch(undefined),
});

export const Route = createFileRoute("/_authenticated/calendar")({
	validateSearch: calendarSearchSchema,
	search: { middlewares: [retainSearchParams(SCOPE_SEARCH_KEYS)] },
	head: pageTitle("Calendar"),
	component: CalendarPage,
});

function CalendarPage() {
	const navigate = useNavigate({ from: "/calendar" });
	const search = useSearch({ from: "/_authenticated/calendar" });
	const { year, month } = search;
	const { hasTrades } = useOnboarding();

	const goTo = (y: number, m: number, options?: { replace: boolean }) => {
		const first = new Date(y, m - 1, 1);
		navigate({
			search: (prev) => ({
				...prev,
				year: first.getFullYear(),
				month: first.getMonth() + 1,
				day: undefined,
			}),
			...options,
			resetScroll: false,
		});
	};
	const chooseDay = (day: string) =>
		navigate({
			search: (prev) => ({
				...prev,
				year: Number(day.slice(0, 4)),
				month: Number(day.slice(5, 7)),
				day,
			}),
			replace: true,
			resetScroll: false,
		});
	const setFilters = (filters: JournalFilters) =>
		navigate({ search: { ...search, ...filters } });

	return (
		<div className="app-page">
			<AppPageHeader
				title="Calendar"
				filters={<FilterChips filters={search} onFiltersChange={setFilters} />}
			/>
			<MonthStrip
				search={search}
				year={year}
				month={month}
				onMonthChange={goTo}
			/>
			<main className="page-frame space-y-4">
				<FilterBar filters={search} onFiltersChange={setFilters} />
				{hasTrades === false && (
					<FirstTradeEmptyState
						icon={CalendarDays}
						title="Your calendar fills in as you trade"
						description="Each day you trade shows its result here. Log a trade to see your first day."
					/>
				)}
				{hasTrades !== false && (
					<MonthAndDay
						search={search}
						onMonthChange={goTo}
						onDayChange={chooseDay}
					/>
				)}
			</main>
		</div>
	);
}

function MonthAndDay({
	search,
	onMonthChange,
	onDayChange,
}: {
	search: z.infer<typeof calendarSearchSchema>;
	onMonthChange: (year: number, month: number) => void;
	onDayChange: (day: string) => void;
}) {
	const { year, month } = search;
	const calendar = useCalendarMonth(search, year, month);
	const summary = useRef<HTMLDivElement>(null);
	const { data, days } = calendar;
	const today = toDayKey(new Date(), calendar.timeZone);
	const day =
		search.day && days.includes(search.day)
			? search.day
			: defaultDay(data, days, today);
	const isReady = !calendar.isLoading && !calendar.isError;

	return (
		<div className="grid gap-x-7 gap-y-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
			<section aria-label="Month" className="min-w-0">
				<MonthHeader
					year={year}
					month={month}
					shown={isReady ? calendar : undefined}
					search={search}
					onMonthChange={onMonthChange}
					onToday={() => onDayChange(today)}
				/>
				{calendar.isLoading && <MonthSkeleton />}
				{calendar.isError && (
					<LoadError what="The month" onRetry={calendar.retry} />
				)}
				{isReady && (
					<MonthGrid
						month={calendar}
						search={search}
						selectedDay={day}
						onSelect={(next) => {
							onDayChange(next);
							// On a phone the panel is under the month and can be off the screen.
							summary.current?.scrollIntoView({ block: "nearest" });
						}}
					/>
				)}
				{isReady && calendar.isRulesError && (
					<LoadError what="Broken rules" onRetry={calendar.retryRules} />
				)}
			</section>
			{isReady && (
				<aside
					aria-label="Day"
					className="border-t pt-4 lg:border-t-0 lg:border-l lg:pt-1.5 lg:pl-7"
				>
					<DayPanel
						date={day}
						day={data[day]}
						breaks={calendar.ruleBreaks[day] ?? []}
						isToday={day === today}
						search={search}
						isFiltered={calendar.isFiltered}
						summaryRef={summary}
					/>
				</aside>
			)}
		</div>
	);
}

function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
	return (
		<div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
			<p role="alert">{`${what} did not load. Check your connection.`}</p>
			<Button variant="outline" size="sm" onClick={onRetry}>
				Try again
			</Button>
		</div>
	);
}
