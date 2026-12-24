import {
	createFileRoute,
	Navigate,
	retainSearchParams,
	useNavigate,
	useSearch,
} from "@tanstack/react-router";
import { BookOpen } from "lucide-react";
import { useEffect } from "react";
import { AppPageHeader } from "@/components/app-page-header";
import { BrokerSyncNotice } from "@/components/broker/broker-sync-notice";
import { AccountEntriesPanel } from "@/components/journal/AccountEntriesPanel";
import { BulkEditBar } from "@/components/journal/bulk-edit-bar";
import { ExportDialog } from "@/components/journal/export-dialog";
import { FilterBar, type JournalFilters } from "@/components/journal/FilterBar";
import { FilterChips } from "@/components/journal/filter-chips";
import { GroupSuggestionsNotice } from "@/components/journal/group-positions-dialog";
import { ImportDialog } from "@/components/journal/import-dialog";
import {
	JournalTable,
	JournalTableSkeleton,
} from "@/components/journal/JournalTable";
import { JournalPagination } from "@/components/journal/journal-pagination";
import { FirstTradeEmptyState } from "@/components/onboarding/first-trade-empty-state";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCurrency } from "@/hooks/use-currency";
import { useJournalEntries } from "@/hooks/use-journal-entries";
import { useIsJournalFirstRun } from "@/hooks/use-onboarding";
import { useTradeSelection } from "@/hooks/use-trade-selection";
import { useAccountStore } from "@/lib/account-store";
import { formatMoney } from "@/lib/currency";
import {
	JournalIntent,
	type JournalSearch,
	JournalView,
	journalSearchSchema,
	SCOPE_SEARCH_KEYS,
} from "@/lib/journal-search";
import { plural } from "@/lib/risk-rule-format";
import { toTradeListSearch } from "@/lib/trade-list";
import {
	isDefaultTradeSort,
	nextTradeSort,
	tradeSortSchema,
} from "@/lib/trade-sort";

export const Route = createFileRoute("/_authenticated/trades")({
	validateSearch: journalSearchSchema,
	search: { middlewares: [retainSearchParams(SCOPE_SEARCH_KEYS)] },
	component: TradesPage,
});

type JournalData = ReturnType<typeof useJournalEntries>;

const VIEW_LABELS: Record<JournalView, string> = {
	[JournalView.All]: "All entries",
	[JournalView.Trades]: "Trades",
	[JournalView.Adjustments]: "Adjustments",
	[JournalView.Funding]: "Funding",
};

function journalTotals(
	{ total, closedSummary, adjustmentCount }: JournalData,
	currency: string,
) {
	const netPnl = formatMoney(closedSummary.netPnl, currency, { signed: true });
	return `${plural(total, "trade")}, ${closedSummary.count} closed, net P&L ${netPnl}, ${plural(adjustmentCount, "adjustment")}`;
}

function TradesPage() {
	const navigate = useNavigate({ from: "/trades" });
	const search = useSearch({ from: "/_authenticated/trades" });
	const journal = useJournalEntries(search);
	const currency = useCurrency();
	useEffect(
		() =>
			useAccountStore.subscribe(() =>
				navigate({ search: (prev) => ({ ...prev, page: 1 }), replace: true }),
			),
		[navigate],
	);
	const isJournalView =
		search.view === JournalView.All || search.view === JournalView.Trades;
	const setFilters = (filters: JournalFilters) =>
		navigate({ search: { ...search, ...filters, page: 1 } });

	return (
		<div className="app-page">
			<AppPageHeader
				title="Trades"
				isLogTradeOpen={search.intent === JournalIntent.Log}
				filters={
					isJournalView && (
						<FilterChips filters={search} onFiltersChange={setFilters} />
					)
				}
			/>
			<main className="page-frame space-y-4">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<Tabs
						value={search.view}
						onValueChange={(view) =>
							navigate({
								search: { ...search, view: view as JournalView, page: 1 },
							})
						}
						className="max-w-full"
					>
						<TabsList className="max-w-full justify-start overflow-x-auto">
							{Object.values(JournalView).map((view) => (
								<TabsTrigger key={view} value={view}>
									{VIEW_LABELS[view]}
								</TabsTrigger>
							))}
						</TabsList>
					</Tabs>
					<div className="flex flex-wrap gap-2">
						{isJournalView && (
							<ExportDialog search={search} total={journal.total} />
						)}
						<ImportDialog />
					</div>
				</div>
				<BrokerSyncNotice />
				{isJournalView && (
					<>
						<FilterBar filters={search} onFiltersChange={setFilters} />
						<p className="text-sm text-muted-foreground">
							{journalTotals(journal, currency)}
						</p>
					</>
				)}
				{search.view === JournalView.Adjustments && (
					<AccountEntriesPanel mode="adjustments" />
				)}
				{search.view === JournalView.Funding && (
					<AccountEntriesPanel mode="funding" />
				)}
				{isJournalView && (
					<JournalTradesSection search={search} journal={journal} />
				)}
			</main>
		</div>
	);
}

function JournalTradesSection({
	search,
	journal,
}: {
	search: JournalSearch;
	journal: JournalData;
}) {
	const navigate = useNavigate({ from: "/trades" });
	const selection = useTradeSelection(journal.filter);
	const selectedIds = [...selection.selectedIds];
	const isFirstRun = useIsJournalFirstRun(search.view, journal.adjustmentCount);
	const sort = tradeSortSchema.parse(search);
	const hidesAdjustments =
		search.view === JournalView.All &&
		journal.adjustmentCount > 0 &&
		!isDefaultTradeSort(sort);

	if (isFirstRun)
		return (
			<FirstTradeEmptyState
				icon={BookOpen}
				title="Your journal is empty"
				description="Connect Exness or Binance in Settings to sync your trades, import an Exness CSV, or log a trade by hand."
			/>
		);
	if (journal.isLoading) return <JournalTableSkeleton />;
	const lastPage = Math.max(journal.totalPages, 1);
	if (search.page > lastPage)
		return (
			<Navigate to="/trades" search={{ ...search, page: lastPage }} replace />
		);
	return (
		<>
			<GroupSuggestionsNotice />
			{hidesAdjustments && (
				<p className="text-sm text-muted-foreground">
					Adjustments show only when you sort by date, newest first.
				</p>
			)}
			<JournalTable
				entries={journal.entries}
				selection={selection}
				sort={{
					current: sort,
					onSortChange: (field) =>
						navigate({
							search: { ...search, ...nextTradeSort(sort, field), page: 1 },
						}),
				}}
				onTradeClick={(trade) =>
					navigate({
						to: "/trades/$tradeId",
						params: { tradeId: String(trade.id) },
						search: toTradeListSearch(search),
					})
				}
				emptyMessage={
					search.view === JournalView.All
						? "No entries match this section."
						: "No trades match this section."
				}
			/>
			<JournalPagination
				page={journal.page}
				totalPages={journal.totalPages}
				total={journal.total}
				onPageChange={(page) => navigate({ search: { ...search, page } })}
			/>
			{selectedIds.length > 0 && (
				<BulkEditBar
					selectedIds={selectedIds}
					matchingTotal={journal.total}
					isSelectingAll={selection.isSelectingAll}
					onSelectAllMatching={selection.selectAllMatching}
					onClear={selection.clear}
				/>
			)}
		</>
	);
}
