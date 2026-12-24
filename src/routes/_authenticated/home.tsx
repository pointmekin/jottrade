import {
	createFileRoute,
	retainSearchParams,
	useNavigate,
	useSearch,
} from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import { AppPageHeader } from "@/components/app-page-header";
import {
	AccountSummary,
	AccountSummarySkeleton,
} from "@/components/dashboard/account-summary";
import { EquityCurveSection } from "@/components/dashboard/equity-curve-section";
import { FundingNotice } from "@/components/dashboard/funding-notice";
import { RiskSection } from "@/components/dashboard/risk-section";
import { RulesComplianceSection } from "@/components/dashboard/rules-compliance-section";
import { RulesTodayCard } from "@/components/dashboard/rules-today-card";
import { ScopeNotice } from "@/components/dashboard/scope-notice";
import { FilterBar, type JournalFilters } from "@/components/journal/FilterBar";
import { FilterChips } from "@/components/journal/filter-chips";
import { OnboardingChecklist } from "@/components/onboarding/onboarding-checklist";
import { SetupCalculator } from "@/components/tools/SetupCalculator";
import { useDashboardAnalytics } from "@/hooks/use-dashboard-analytics";
import { useOnboarding } from "@/hooks/use-onboarding";
import {
	CLEARED_TRADE_FILTERS,
	dashboardSearchSchema,
	SCOPE_SEARCH_KEYS,
} from "@/lib/journal-search";
import { describePeriod, PeriodPreset } from "@/lib/period";

export const Route = createFileRoute("/_authenticated/home")({
	validateSearch: dashboardSearchSchema,
	search: { middlewares: [retainSearchParams(SCOPE_SEARCH_KEYS)] },
	component: HomePage,
});

function HomePage() {
	const navigate = useNavigate({ from: "/home" });
	const search = useSearch({ from: "/_authenticated/home" });
	const {
		summary,
		advanced,
		scope: analysisScope,
	} = useDashboardAnalytics(search);
	const { isChecklistVisible } = useOnboarding();

	const stats = summary.data?.stats;
	const scope = summary.data?.scope;
	const isScoped = scope?.isFiltered || search.period !== PeriodPreset.All;
	const periodLabel = describePeriod({
		preset: search.period,
		from: search.dateFrom,
		to: search.dateTo,
	});
	const hasFunding = stats
		? stats.openingBalance !== 0 || stats.netDeposits !== 0
		: true;

	const setFilters = (filters: JournalFilters) =>
		navigate({ search: { ...search, ...filters } });

	return (
		<div className="app-page">
			<AppPageHeader
				title="Home"
				filters={<FilterChips filters={search} onFiltersChange={setFilters} />}
			/>
			<main className="page-frame">
				<FilterBar filters={search} onFiltersChange={setFilters} />
				{scope && (
					<ScopeNotice
						scope={scope}
						isEmpty={Boolean(isScoped && stats?.totalTrades === 0)}
						onClear={() =>
							navigate({
								search: {
									...CLEARED_TRADE_FILTERS,
									period: PeriodPreset.All,
									dateFrom: undefined,
									dateTo: undefined,
								},
							})
						}
					/>
				)}
				<OnboardingChecklist />
				{!hasFunding && !isChecklistVisible && <FundingNotice />}
				{stats ? (
					<AccountSummary
						stats={stats}
						isAllTime={search.period === PeriodPreset.All}
						isAccountWide={scope?.isFiltered}
					/>
				) : (
					<AccountSummarySkeleton />
				)}
				<EquityCurveSection
					data={summary.data?.equityCurve ?? []}
					isLoading={summary.isLoading}
					totalTrades={stats?.totalTrades ?? 0}
					periodLabel={periodLabel}
					isAccountWide={scope?.isFiltered}
				/>
				<RulesTodayCard />
				<RiskSection
					data={advanced.data}
					isLoading={advanced.isLoading}
					isAccountWide={scope?.isFiltered}
				/>
				<RulesComplianceSection
					scope={analysisScope}
					periodLabel={periodLabel}
				/>
				<details className="page-section group">
					<summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-md [&::-webkit-details-marker]:hidden">
						<span>
							<span className="block text-base font-medium">
								Position size calculator
							</span>
							<span className="text-xs text-muted-foreground block">
								Plan a setup before you take it
							</span>
						</span>
						<ChevronDown className="size-4 text-muted-foreground transition-transform duration-200 group-open:rotate-180" />
					</summary>
					<div className="mt-4">
						<SetupCalculator />
					</div>
				</details>
			</main>
		</div>
	);
}
