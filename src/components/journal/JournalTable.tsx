import { ArrowDown, ArrowUp } from "lucide-react";
import { useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { TableHead } from "@/components/ui/table";
import type { TradeSelection } from "@/hooks/use-trade-selection";
import { scaleOf } from "@/lib/bar-scale";
import type { Trade } from "@/lib/trade";
import { useTradeColumnsStore } from "@/lib/trade-columns-store";
import { type ClockOf, groupTrades, TradeGroupKind } from "@/lib/trade-list";
import { calculateRealizedR } from "@/lib/trade-risk";
import {
	isDaySort,
	SortDirection,
	type TradeSort,
	type TradeSortField,
} from "@/lib/trade-sort";
import { cn } from "@/lib/utils";
import {
	type AccountOf,
	type TradeColumn,
	tradeColumns,
} from "./journal-columns";
import {
	type GroupSummary,
	type ReviewLink,
	TradeGroupHeading,
} from "./trade-group-heading";
import { type RowActions, TradeRow } from "./trade-row";

const SKELETON_ROWS = Array.from({ length: 12 }, (_, index) => `row-${index}`);

export function JournalTableSkeleton() {
	return (
		<div aria-busy="true" className="space-y-[19px] py-10">
			<p className="sr-only">Loading trades</p>
			{SKELETON_ROWS.map((key) => (
				<Skeleton key={key} className="h-4 w-full" />
			))}
		</div>
	);
}

const ARIA_SORT = {
	[SortDirection.Asc]: "ascending",
	[SortDirection.Desc]: "descending",
} as const;

const SORT_ICON = {
	[SortDirection.Asc]: ArrowUp,
	[SortDirection.Desc]: ArrowDown,
};

function ColumnHead({
	column,
	sort,
	onSortChange,
}: {
	column: TradeColumn;
	sort: TradeSort;
	onSortChange: (field: TradeSortField) => void;
}) {
	const field = column.sort;
	const direction = field === sort.sort ? sort.dir : undefined;
	const Icon = direction && SORT_ICON[direction];
	const isPlain = typeof column.header === "string";
	return (
		<TableHead
			aria-sort={direction && ARIA_SORT[direction]}
			className={cn("pr-3 pl-0", column.className, "text-muted-foreground")}
		>
			{field ? (
				<span className="inline-flex items-center gap-1">
					{!isPlain && column.header}
					<button
						type="button"
						aria-label={`Sort by ${column.sortLabel}`}
						className={cn(
							"inline-flex h-6 items-center gap-1 rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
							direction && "text-foreground",
						)}
						onClick={() => onSortChange(field)}
					>
						{isPlain && column.header}
						{Icon && <Icon className="size-3" />}
						{!isPlain && !Icon && <ArrowDown className="size-3" />}
					</button>
				</span>
			) : (
				column.header
			)}
		</TableHead>
	);
}

function SelectPageHead({
	trades,
	selection,
}: {
	trades: Trade[];
	selection: TradeSelection;
}) {
	const pageIds = trades.map(({ id }) => id);
	const selected = pageIds.filter((id) => selection.selectedIds.has(id)).length;
	const isAll = selected === pageIds.length;
	return (
		<TableHead className="p-0">
			<Checkbox
				checked={selected > 0 && !isAll ? "indeterminate" : isAll}
				onCheckedChange={() => selection.onTogglePage(pageIds, !isAll)}
				aria-label="Select all trades on this page"
				className={cn(
					"mx-auto block",
					!selection.isSelecting &&
						"hidden opacity-0 focus-visible:opacity-100 group-hover/head:opacity-100 md:block pointer-coarse:opacity-100",
				)}
			/>
		</TableHead>
	);
}

export interface JournalTableProps {
	trades: Trade[];
	summary: GroupSummary;
	currency: string;
	clockOf: ClockOf;
	/** Only for a list of several accounts. */
	accountOf?: AccountOf;
	sort: TradeSort;
	onSortChange: (field: TradeSortField) => void;
	selection: TradeSelection;
	review?: ReviewLink;
	openId?: number;
	onPeek?: (tradeId: number) => void;
}

/** Open trades, then one group for each day. Another order has no groups. */
export function JournalTable({
	trades,
	summary,
	currency,
	clockOf,
	accountOf,
	sort,
	onSortChange,
	selection,
	review,
	openId,
	onPeek,
}: JournalTableProps) {
	const hasMoreColumns = useTradeColumnsStore((state) => state.hasMoreColumns);
	const [lastFocusId, onFocusRow] = useState<number>();
	const columns = tradeColumns(hasMoreColumns, Boolean(accountOf));
	const groups = isDaySort(sort) ? groupTrades(trades, clockOf) : [];
	// One link is enough: Reviews lists the other days.
	const reviewKey = groups.find(({ key, kind }) => {
		const day = kind === TradeGroupKind.Day && summary.days[key];
		return day && !day.isReviewed && review?.isPastDay(key);
	})?.key;
	const rScale = scaleOf(
		trades.map((trade) => calculateRealizedR(trade, currency) ?? 0),
	);
	const isOnPage = (id?: number) => trades.some((trade) => trade.id === id);
	const actions: RowActions = {
		openId,
		onPeek,
		focusId: [lastFocusId, openId].find(isOnPage) ?? trades[0]?.id,
		onFocusRow,
	};
	const rowsOf = (rows: Trade[]) =>
		rows.map((trade) => (
			<TradeRow
				key={trade.id}
				trade={trade}
				columns={columns}
				context={{
					currency,
					sort,
					clock: clockOf(trade),
					accountOf,
					rScale,
					hasMoreColumns,
				}}
				selection={selection}
				actions={actions}
			/>
		));

	return (
		<div className="@container -mx-4 md:-mx-7">
			<div className="overflow-x-auto">
				<table aria-label="Trades" className="w-full text-sm">
					<thead
						data-column-heads
						className="hidden border-b border-border bg-secondary @2xl:table-header-group"
					>
						<tr className="group/head">
							<SelectPageHead trades={trades} selection={selection} />
							{columns.map((column) => (
								<ColumnHead
									key={column.id}
									column={column}
									sort={sort}
									onSortChange={onSortChange}
								/>
							))}
							<td />
						</tr>
					</thead>
					{isDaySort(sort) ? (
						groups.map((group) => (
							<tbody
								key={group.key}
								className="not-first-of-type:border-t not-first-of-type:border-border"
							>
								<TradeGroupHeading
									group={group}
									summary={summary}
									columns={columns}
									currency={currency}
									review={group.key === reviewKey ? review : undefined}
								/>
								{rowsOf(group.trades)}
							</tbody>
						))
					) : (
						<tbody>{rowsOf(trades)}</tbody>
					)}
				</table>
			</div>
		</div>
	);
}
