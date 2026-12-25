import {
	createFileRoute,
	retainSearchParams,
	useNavigate,
	useSearch,
} from "@tanstack/react-router";
import { AccountRequired } from "@/components/account/account-required";
import { AppPageHeader } from "@/components/app-page-header";
import { HomeContent } from "@/components/home/home-content";
import type { JournalFilters } from "@/components/journal/FilterBar";
import { FilterChips } from "@/components/journal/filter-chips";
import { NoTradesYet } from "@/components/journal/trade-list-states";
import { OnboardingChecklist } from "@/components/onboarding/onboarding-checklist";
import { dashboardSearchSchema, SCOPE_SEARCH_KEYS } from "@/lib/journal-search";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/_authenticated/home")({
	validateSearch: dashboardSearchSchema,
	search: { middlewares: [retainSearchParams(SCOPE_SEARCH_KEYS)] },
	head: pageTitle("Home"),
	component: HomePage,
});

function HomePage() {
	const navigate = useNavigate({ from: "/home" });
	const search = useSearch({ from: "/_authenticated/home" });
	const setFilters = (filters: JournalFilters) =>
		navigate({ search: { ...search, ...filters } });

	return (
		<div className="app-page">
			<AppPageHeader
				title="Home"
				filters={<FilterChips filters={search} onFiltersChange={setFilters} />}
			/>
			<div className="px-4 pb-4 empty:hidden md:px-7">
				<OnboardingChecklist />
			</div>
			<AccountRequired className="px-4 pt-2 md:px-7">
				{(account) =>
					account.tradeCount === 0 ? (
						<main className="page-frame">
							<NoTradesYet />
						</main>
					) : (
						<HomeContent key={account.id} onFiltersChange={setFilters} />
					)
				}
			</AccountRequired>
		</div>
	);
}
