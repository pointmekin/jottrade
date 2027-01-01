import { Navigate, useNavigate } from "@tanstack/react-router";
import { GroupSuggestionsNotice } from "@/components/journal/group-positions-dialog";
import { Button } from "@/components/ui/button";
import { useCurrency } from "@/hooks/use-currency";
import { useClockOf, useDayClock } from "@/hooks/use-day-clock";
import { useOnboarding } from "@/hooks/use-onboarding";
import { useReviewLink } from "@/hooks/use-review-link";
import { useTradeAccount } from "@/hooks/use-trade-account";
import type { TradeListData, useTradeList } from "@/hooks/use-trade-list";
import type { useTradeSelection } from "@/hooks/use-trade-selection";
import { isTradeAttributeFiltered } from "@/lib/analysis-scope";
import {
	CLEARED_TRADE_FILTERS,
	type JournalSearch,
	toPeriodSearch,
} from "@/lib/journal-search";
import { PeriodPreset } from "@/lib/period";
import {
	describeTradeSort,
	isDaySort,
	nextTradeSort,
	type TradeSortField,
	tradeSortSchema,
} from "@/lib/trade-sort";
import { cn } from "@/lib/utils";
import { BulkEditBar } from "./bulk-edit-bar";
import { JournalTable, JournalTableSkeleton } from "./JournalTable";
import { ListPages, TradeListFooter } from "./trade-list-footer";
import {
	ListFailed,
	ListOutdated,
	NoMatches,
	NoTradesYet,
} from "./trade-list-states";

interface TradeListProps {
	search: JournalSearch;
	list: ReturnType<typeof useTradeList>;
	selection: ReturnType<typeof useTradeSelection>;
	openId?: number;
	onPeek?: (tradeId: number) => void;
}

/** While a page loads, the total is the one of the page before, which can be old. */
const isPastEnd = (
	page: number,
	lastPage: number,
	{ isTurning }: TradeListProps["list"],
) => page > lastPage && !isTurning;

/** One of: loading, failed, no trades yet, no matches, or the trades. */
export function TradeList(props: TradeListProps) {
	const { search, list } = props;
	const navigate = useNavigate({ from: "/trades" });
	const { hasTrades } = useOnboarding();
	const { data } = list;
	const retry = { isRetrying: list.isFetching, onRetry: list.retry };

	if (list.isLoading) return <JournalTableSkeleton />;
	if (!data) return <ListFailed {...retry} />;
	if (data.total === 0) {
		const isFiltered = list.filter && isTradeAttributeFiltered(list.filter);
		const isAllTime = search.period === PeriodPreset.All;
		if (hasTrades === false || (isAllTime && !isFiltered))
			return <NoTradesYet />;
		const show = (patch: Partial<JournalSearch>) =>
			navigate({ search: { ...search, ...patch, page: 1 } });
		return (
			<>
				<GroupSuggestionsNotice />
				<NoMatches
					onClearFilters={
						isFiltered ? () => show(CLEARED_TRADE_FILTERS) : undefined
					}
					onShowAllTime={
						isAllTime
							? undefined
							: () => show(toPeriodSearch({ preset: PeriodPreset.All }))
					}
				/>
			</>
		);
	}
	const lastPage = Math.ceil(data.total / data.pageSize);
	if (isPastEnd(search.page, lastPage, list))
		return (
			<Navigate to="/trades" search={{ ...search, page: lastPage }} replace />
		);
	return (
		<>
			{list.isError && <ListOutdated {...retry} />}
			<GroupSuggestionsNotice />
			<LoadedList {...props} data={data} />
		</>
	);
}

function LoadedList({
	search,
	list,
	selection,
	openId,
	onPeek,
	data,
}: TradeListProps & { data: TradeListData }) {
	const navigate = useNavigate({ from: "/trades" });
	const currency = useCurrency();
	const clock = useDayClock();
	const clockOf = useClockOf();
	const accountOf = useTradeAccount();
	const review = useReviewLink(clock);
	const pageIds = data.trades.map(({ id }) => id);
	const setPage = (page: number) => navigate({ search: { ...search, page } });
	const pages = {
		total: data.total,
		page: data.page,
		pageSize: data.pageSize,
		// A second press while a page loads goes on from the page that loads.
		askedPage: search.page,
		onPageChange: setPage,
		onPageIntent: list.prefetchPage,
	};
	const isPageSelected = pageIds.every((id) => selection.selectedIds.has(id));
	return (
		<>
			{!isDaySort(data.sort) && (
				<p className="py-1 text-sm text-muted-foreground">
					Sorted by {describeTradeSort(data.sort)}.{" "}
					<Button
						variant="link"
						className="h-auto px-0 pointer-coarse:h-auto pointer-coarse:px-0"
						onClick={() =>
							navigate({
								search: { ...search, sort: undefined, dir: undefined, page: 1 },
							})
						}
					>
						Back to days
					</Button>
				</p>
			)}
			{list.isTurning && list.isOffline && (
				<output className="block py-1 text-sm text-muted-foreground">
					You are offline. The list changes when you are online again.
				</output>
			)}
			<div
				aria-busy={list.isTurning}
				className={cn(
					list.isTurning &&
						"opacity-50 transition-opacity delay-200 duration-150 motion-reduce:duration-0",
				)}
			>
				<JournalTable
					trades={data.trades}
					summary={data}
					currency={currency}
					clockOf={clockOf}
					accountOf={accountOf}
					sort={data.sort}
					onSortChange={(field: TradeSortField) => {
						const asked = tradeSortSchema.parse(search);
						navigate({
							search: { ...search, ...nextTradeSort(asked, field), page: 1 },
						});
					}}
					selection={selection}
					review={review}
					openId={openId}
					onPeek={onPeek}
				/>
			</div>
			{selection.isSelecting && (
				<div className="mt-2 flex justify-center text-sm">
					<ListPages {...pages} />
				</div>
			)}
			<div
				className={cn(
					"@container -mx-4 border-t border-border bg-card px-4 md:sticky md:bottom-0 md:z-10 md:-mx-7 md:px-7",
					selection.isSelecting &&
						"sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 md:bottom-0",
				)}
			>
				{selection.isSelecting ? (
					<BulkEditBar
						selectedIds={[...selection.selectedIds]}
						onlyTrade={
							selection.selectedIds.size === 1
								? data.trades.find(({ id }) => selection.selectedIds.has(id))
								: undefined
						}
						matchingTotal={data.total}
						isSelectingAll={selection.isSelectingAll}
						onSelectPage={
							isPageSelected
								? undefined
								: () => selection.onTogglePage(pageIds, true)
						}
						onSelectAllMatching={selection.selectAllMatching}
						onClear={selection.clear}
					/>
				) : (
					<TradeListFooter
						summary={data.closedSummary}
						currency={currency}
						pages={pages}
					/>
				)}
			</div>
		</>
	);
}
