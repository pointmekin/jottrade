import { useIsFetching } from "@tanstack/react-query";
import {
	createFileRoute,
	Outlet,
	retainSearchParams,
	useNavigate,
	useSearch,
} from "@tanstack/react-router";
import { CountedAccounts } from "@/components/account/counted-accounts";
import { AppPageHeader } from "@/components/app-page-header";
import { InsightsNav } from "@/components/insights/insights-nav";
import type { JournalFilters } from "@/components/journal/FilterBar";
import { FilterButton } from "@/components/journal/filter-button";
import { FilterChips } from "@/components/journal/filter-chips";
import { PeriodStrip } from "@/components/period/period-strip";
import { useHeldHeight } from "@/hooks/use-held-height";
import {
	SCOPE_SEARCH_KEYS,
	scopeSearchSchema,
	toPeriodSearch,
} from "@/lib/journal-search";
import { QueryKey } from "@/lib/query-keys";

export const Route = createFileRoute("/_authenticated/insights")({
	validateSearch: scopeSearchSchema,
	search: { middlewares: [retainSearchParams(SCOPE_SEARCH_KEYS)] },
	component: InsightsLayout,
});

const PAGE_KEYS = new Set<unknown>([
	QueryKey.PerformanceInsights,
	QueryKey.HabitInsights,
	QueryKey.StrategyPerformance,
	QueryKey.RuleInsights,
]);

function InsightsLayout() {
	const navigate = useNavigate();
	const search = useSearch({ from: "/_authenticated/insights" });
	const firstLoads = useIsFetching({
		predicate: ({ queryKey, state }) =>
			PAGE_KEYS.has(queryKey[0]) && state.data === undefined,
	});
	const main = useHeldHeight<HTMLElement>(firstLoads > 0);
	const setFilters = (filters: JournalFilters) =>
		navigate({ to: ".", search: (prev) => ({ ...prev, ...filters }) });

	return (
		<div className="app-page">
			<AppPageHeader
				title="Insights"
				actions={<FilterButton filters={search} onFiltersChange={setFilters} />}
				filters={
					<div className="flex min-w-0 flex-col md:flex-row md:items-center md:gap-3">
						<InsightsNav />
						<FilterChips filters={search} onFiltersChange={setFilters} hasAll />
					</div>
				}
			/>
			<PeriodStrip
				search={search}
				onChange={(selection, options) =>
					navigate({
						to: ".",
						search: (prev) => ({ ...prev, ...toPeriodSearch(selection) }),
						...options,
						resetScroll: false,
					})
				}
			/>
			<main ref={main} className="page-frame space-y-10">
				<CountedAccounts />
				<Outlet />
			</main>
		</div>
	);
}
