import {
	createFileRoute,
	retainSearchParams,
	useNavigate,
	useSearch,
} from "@tanstack/react-router";
import { AccountsPending } from "@/components/account/account-required";
import { CountedAccounts } from "@/components/account/counted-accounts";
import { AppPageHeader } from "@/components/app-page-header";
import { HomeContent } from "@/components/home/home-content";
import type { JournalFilters } from "@/components/journal/FilterBar";
import { FilterButton } from "@/components/journal/filter-button";
import { FilterChips } from "@/components/journal/filter-chips";
import { NoTradesYet } from "@/components/journal/trade-list-states";
import { OnboardingChecklist } from "@/components/onboarding/onboarding-checklist";
import { useAccounts } from "@/hooks/use-accounts";
import { dashboardSearchSchema, SCOPE_SEARCH_KEYS } from "@/lib/journal-search";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/_authenticated/home")({
	validateSearch: dashboardSearchSchema,
	search: { middlewares: [retainSearchParams(SCOPE_SEARCH_KEYS)] },
	head: pageTitle("Home"),
	component: HomePage,
});

/** The active account, or the counted accounts together. */
function useShownAccounts() {
	const { activeAccount, group } = useAccounts();
	return group?.accounts ?? (activeAccount ? [activeAccount] : []);
}

function HomePage() {
	const navigate = useNavigate({ from: "/home" });
	const search = useSearch({ from: "/_authenticated/home" });
	const hasTrades = useShownAccounts().some(({ tradeCount }) => tradeCount > 0);
	const setFilters = (filters: JournalFilters) =>
		navigate({ search: { ...search, ...filters } });

	return (
		<div className="app-page">
			<AppPageHeader
				title="Home"
				actions={
					hasTrades && (
						<FilterButton filters={search} onFiltersChange={setFilters} />
					)
				}
				filters={
					<FilterChips filters={search} onFiltersChange={setFilters} hasAll />
				}
			/>
			<div className="px-4 pb-4 empty:hidden md:px-7">
				<OnboardingChecklist />
			</div>
			<HomeBody />
		</div>
	);
}

/** Home of the active account, or of the counted accounts together. */
function HomeBody() {
	const { activeAccount, group } = useAccounts();
	const shown = useShownAccounts();
	if (!group && !activeAccount)
		return <AccountsPending className="px-4 pt-2 md:px-7" />;
	if (shown.every(({ tradeCount }) => tradeCount === 0))
		return (
			<main className="page-frame">
				<CountedAccounts isWhole className="mb-6" />
				{shown.length > 0 && <NoTradesYet />}
			</main>
		);
	return (
		<HomeContent key={group ? `all-${group.currency}` : activeAccount?.id} />
	);
}
