import {
	createFileRoute,
	redirect,
	retainSearchParams,
	useNavigate,
	useSearch,
} from "@tanstack/react-router";
import { useEffect } from "react";
import { CountedAccounts } from "@/components/account/counted-accounts";
import { AppPageHeader } from "@/components/app-page-header";
import { BrokerSyncNotice } from "@/components/broker/broker-sync-notice";
import { AccountEntriesLink } from "@/components/journal/account-entries-link";
import { FilterBar, type JournalFilters } from "@/components/journal/FilterBar";
import { FilterChips } from "@/components/journal/filter-chips";
import { ImportButton } from "@/components/journal/import-button";
import { ListMenu } from "@/components/journal/list-menu";
import { TradeList } from "@/components/journal/trade-list";
import { TradePanel } from "@/components/journal/trade-panel";
import { PeriodStrip } from "@/components/period/period-strip";
import { NoImportInSample } from "@/components/sample/sample-notice";
import { useAccounts } from "@/hooks/use-accounts";
import { useHasSidePanel } from "@/hooks/use-has-side-panel";
import { useHeldHeight } from "@/hooks/use-held-height";
import { useTradeList } from "@/hooks/use-trade-list";
import { useTradeSelection } from "@/hooks/use-trade-selection";
import { AccountEntriesView } from "@/lib/account-entry";
import { useAccountStore } from "@/lib/account-store";
import {
	JournalIntent,
	journalSearchSchema,
	SCOPE_SEARCH_KEYS,
	toPeriodSearch,
} from "@/lib/journal-search";
import { pageTitle } from "@/lib/page-title";
import { rowLinkOf, tradePage } from "@/lib/trade-list";
import { tradeSortSchema } from "@/lib/trade-sort";

const ENTRIES_VIEWS = Object.values(AccountEntriesView);

export const Route = createFileRoute("/_authenticated/trades")({
	validateSearch: journalSearchSchema,
	search: { middlewares: [retainSearchParams(SCOPE_SEARCH_KEYS)] },
	beforeLoad: ({ search }) => {
		// Deposits, withdrawals and adjustments moved next to their account. Old links still name them.
		const entries = ENTRIES_VIEWS.find((view) => view === search.view);
		if (entries)
			throw redirect({
				to: "/settings/accounts",
				search: { entries },
				replace: true,
			});
	},
	head: pageTitle("Trades"),
	component: TradesPage,
});

/** The open trade goes to the next one without a new step for the Back button. */
function usePanel() {
	const navigate = useNavigate({ from: "/trades" });
	const { trade } = useSearch({ from: "/_authenticated/trades" });
	const hasPanel = useHasSidePanel();
	const open = (tradeId: number, position?: number) =>
		navigate({
			search: (prev) => ({
				...prev,
				trade: tradeId,
				page: position === undefined ? prev.page : tradePage(position),
			}),
			replace: trade !== undefined,
			resetScroll: false,
		});
	const handleClose = () => {
		if (trade !== undefined) rowLinkOf(trade)?.focus();
		navigate({
			search: (prev) => ({ ...prev, trade: undefined }),
			replace: true,
			resetScroll: false,
		});
	};
	return {
		openId: hasPanel ? trade : undefined,
		onPeek: hasPanel ? open : undefined,
		open,
		close: handleClose,
	};
}

function TradesPage() {
	const navigate = useNavigate({ from: "/trades" });
	const search = useSearch({ from: "/_authenticated/trades" });
	const list = useTradeList(search);
	const panel = usePanel();
	const selection = useTradeSelection(list.filter);
	const held = useHeldHeight<HTMLDivElement>(list.isLoading);
	useEffect(
		() =>
			useAccountStore.subscribe(() =>
				navigate({
					search: (prev) => ({ ...prev, page: 1, trade: undefined }),
					replace: true,
				}),
			),
		[navigate],
	);
	const setFilters = (filters: JournalFilters) =>
		navigate({ search: { ...search, ...filters, page: 1 } });
	const { scopeId, activeAccount } = useAccounts();
	// The address asks for the panel once, so the same link can open it again.
	const forgetLogTrade = () => {
		if (search.intent === undefined) return;
		navigate({
			search: (prev) => ({ ...prev, intent: undefined }),
			replace: true,
			resetScroll: false,
		});
	};

	return (
		<div className="app-page [--panel-top:8.25rem]">
			<AppPageHeader
				title="Trades"
				isLogTradeOpen={search.intent === JournalIntent.Log}
				onLogTradeClose={forgetLogTrade}
				actions={
					<>
						<AccountEntriesLink />
						{!activeAccount?.isSample && <ImportButton />}
					</>
				}
				filters={<FilterChips filters={search} onFiltersChange={setFilters} />}
			/>
			<PeriodStrip
				search={search}
				onChange={(selection, options) =>
					navigate({
						search: (prev) => ({
							...prev,
							...toPeriodSearch(selection),
							page: 1,
						}),
						...options,
						resetScroll: false,
					})
				}
			/>
			<div className="flex items-start gap-4 px-4 pt-1 pb-4 md:px-7">
				<main className="flex min-w-0 flex-1 flex-col gap-2">
					<CountedAccounts />
					<BrokerSyncNotice />
					{activeAccount?.isSample && <NoImportInSample />}
					<div className="-mx-4 overflow-clip border-y border-border bg-card px-4 md:mx-0 md:rounded-lg md:border-x md:px-7">
						<div className="-mx-4 border-b border-border px-4 py-3 md:-mx-7 md:px-7">
							<FilterBar
								filters={search}
								onFiltersChange={setFilters}
								hasCounts
							>
								<ListMenu
									sort={list.data?.sort ?? tradeSortSchema.parse(search)}
									onSortChange={(sort) =>
										navigate({ search: { ...search, ...sort, page: 1 } })
									}
									onSelectTrades={selection.start}
									search={search}
									total={list.data?.total}
								/>
							</FilterBar>
						</div>
						<div ref={held}>
							<TradeList
								search={search}
								list={list}
								selection={selection}
								openId={panel.openId}
								onPeek={panel.onPeek}
							/>
						</div>
					</div>
				</main>
				{panel.openId !== undefined && scopeId !== undefined && (
					<TradePanel
						tradeId={panel.openId}
						scopeId={scopeId}
						search={search}
						listedTrade={list.data?.trades.find(
							({ id }) => id === panel.openId,
						)}
						onOpen={panel.open}
						onClose={panel.close}
					/>
				)}
			</div>
		</div>
	);
}
