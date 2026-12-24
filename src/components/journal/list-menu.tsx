import { Columns3 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useTradeColumnsStore } from "@/lib/trade-columns-store";
import {
	SortDirection,
	TRADE_SORT_TEXT,
	type TradeSort,
	TradeSortField,
} from "@/lib/trade-sort";

/** The list shows its column heads only where it has room for the columns. The menu is outside of that container. */
const hasRoomForColumns = () =>
	Boolean(
		document.querySelector("[data-column-heads]")?.getClientRects().length,
	);

const upperFirst = (text: string) => text[0].toUpperCase() + text.slice(1);

/** The columns and the order. On a phone it is the only place for the order and for the selection. */
export function ListMenu({
	sort,
	onSortChange,
	onSelectTrades,
}: {
	sort: TradeSort;
	onSortChange: (sort: TradeSort) => void;
	onSelectTrades: () => void;
}) {
	const { hasMoreColumns, setHasMoreColumns } = useTradeColumnsStore();
	const [hasRoom, setHasRoom] = useState(false);
	return (
		<DropdownMenu
			onOpenChange={(isOpen) => {
				if (isOpen) setHasRoom(hasRoomForColumns());
			}}
		>
			<DropdownMenuTrigger asChild>
				<Button variant="ghost" size="icon" aria-label="Columns and order">
					<Columns3 strokeWidth={1.5} />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end" className="w-52">
				{hasRoom && (
					<DropdownMenuCheckboxItem
						checked={hasMoreColumns}
						onCheckedChange={setHasMoreColumns}
					>
						More columns
					</DropdownMenuCheckboxItem>
				)}
				<DropdownMenuItem inset onSelect={onSelectTrades}>
					Select trades
				</DropdownMenuItem>
				<DropdownMenuSeparator />
				<DropdownMenuLabel>Order by</DropdownMenuLabel>
				<DropdownMenuRadioGroup
					value={sort.sort}
					onValueChange={(field) =>
						onSortChange({
							sort: field as TradeSortField,
							dir: SortDirection.Desc,
						})
					}
				>
					{Object.values(TradeSortField).map((field) => (
						<DropdownMenuRadioItem key={field} value={field}>
							{upperFirst(TRADE_SORT_TEXT[field].label)}
						</DropdownMenuRadioItem>
					))}
				</DropdownMenuRadioGroup>
				<DropdownMenuSeparator />
				<DropdownMenuRadioGroup
					aria-label="Direction"
					value={sort.dir}
					onValueChange={(dir) =>
						onSortChange({ ...sort, dir: dir as SortDirection })
					}
				>
					{Object.values(SortDirection).map((dir) => (
						<DropdownMenuRadioItem key={dir} value={dir}>
							{upperFirst(TRADE_SORT_TEXT[sort.sort].order[dir])}
						</DropdownMenuRadioItem>
					))}
				</DropdownMenuRadioGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
