import { Link } from "@tanstack/react-router";
import { Copy } from "lucide-react";
import type { KeyboardEvent, MouseEvent } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { TableCell } from "@/components/ui/table";
import type { TradeSelection } from "@/hooks/use-trade-selection";
import { TRADE_SIDE_LABEL, type Trade } from "@/lib/trade";
import { toTradeListSearch } from "@/lib/trade-list";
import { cn } from "@/lib/utils";
import { DuplicateTradeButton } from "./duplicate-trade-button";
import { BrokenRuleFlag, NoteLine } from "./journal-cells";
import {
	type AccountOf,
	type ListContext,
	SYMBOL_COLUMN,
	type TradeColumn,
} from "./journal-columns";

const ROW_LINK = "[data-trade-link]";

export type RowActions = {
	/** The trade in the side panel. */
	openId?: number;
	/** Opens a trade next to the list. Without it, a trade opens its own page. */
	onPeek?: (tradeId: number) => void;
	/** The one row in the tab order. The up and down keys move it. */
	focusId?: number;
	onFocusRow: (tradeId: number) => void;
};

function neighbourRow(link: HTMLElement, step: number) {
	const links = [
		...(link.closest("table")?.querySelectorAll<HTMLElement>(ROW_LINK) ?? []),
	];
	return links[links.indexOf(link) + step];
}

const isNewTab = (event: MouseEvent) =>
	event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;

/** The link covers the row, so a press anywhere opens the trade, and a new tab works as on every link. */
function RowLink({
	trade,
	selection,
	actions,
}: {
	trade: Trade;
	selection: TradeSelection;
	actions: RowActions;
}) {
	const { openId, onPeek, focusId, onFocusRow } = actions;
	const onClick = (event: MouseEvent) => {
		if (isNewTab(event)) return;
		if (selection.isRowToggle) {
			event.preventDefault();
			selection.onToggle(trade.id);
			return;
		}
		// Enter has no click count. On the trade that is already in the panel it goes on to the page.
		const isEnter = event.detail === 0;
		if (!onPeek || (isEnter && openId === trade.id)) return;
		event.preventDefault();
		onPeek(trade.id);
	};
	const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
		if (event.key === " ") {
			event.preventDefault();
			selection.onToggle(trade.id);
			return;
		}
		const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
		if (!step) return;
		event.preventDefault();
		const next = neighbourRow(event.currentTarget, step);
		if (!next) return;
		next.focus();
		if (openId !== undefined) onPeek?.(Number(next.dataset.tradeLink));
	};
	return (
		<Link
			to="/trades/$tradeId"
			params={{ tradeId: String(trade.id) }}
			search={toTradeListSearch}
			data-trade-link={trade.id}
			tabIndex={focusId === trade.id ? 0 : -1}
			aria-current={openId === trade.id || undefined}
			className="outline-none before:absolute before:inset-0 focus-visible:before:rounded-md focus-visible:before:ring-2 focus-visible:before:ring-ring focus-visible:before:ring-inset"
			onFocus={() => onFocusRow(trade.id)}
			onClick={onClick}
			onKeyDown={onKeyDown}
		>
			{trade.symbol}{" "}
			<span className="text-muted-foreground">
				{TRADE_SIDE_LABEL[trade.side]}
			</span>
		</Link>
	);
}

/** Under the symbol, where the account, the strategy and the note have no column. */
function SecondLines({
	trade,
	accountOf,
}: {
	trade: Trade;
	accountOf?: AccountOf;
}) {
	return (
		<div className="@2xl:hidden">
			{accountOf && (
				<div className="truncate text-xs text-muted-foreground">
					{accountOf(trade)}
				</div>
			)}
			{trade.strategyName && (
				<div className="truncate text-xs text-muted-foreground">
					{trade.strategyName}
				</div>
			)}
			<div className="text-xs">
				<NoteLine trade={trade} />
			</div>
		</div>
	);
}

export function TradeRow({
	trade,
	columns,
	context,
	selection,
	actions,
}: {
	trade: Trade;
	columns: TradeColumn[];
	context: ListContext;
	selection: TradeSelection;
	actions: RowActions;
}) {
	const isSelected = selection.selectedIds.has(trade.id);
	const isOpen = actions.openId === trade.id;
	return (
		<tr
			className={cn(
				"group relative transition-colors hover:bg-accent",
				(isSelected || isOpen) && "bg-pressed hover:bg-pressed",
			)}
		>
			<TableCell
				className={cn(
					"p-0",
					isOpen &&
						"before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:bg-foreground",
					selection.isSelecting
						? "w-10 min-w-10 md:w-7 md:min-w-7"
						: "w-4 min-w-4 md:w-7 md:min-w-7",
				)}
			>
				<Checkbox
					checked={isSelected}
					tabIndex={actions.focusId === trade.id ? 0 : -1}
					onCheckedChange={() => selection.onToggle(trade.id)}
					aria-label={`Select ${trade.symbol} trade`}
					className={cn(
						"relative z-1 mx-auto block",
						!selection.isSelecting &&
							"hidden opacity-0 group-hover:opacity-100 focus-visible:opacity-100 md:block pointer-coarse:opacity-100",
					)}
				/>
			</TableCell>
			{columns.map((column) => (
				<TableCell
					key={column.id}
					className={cn("py-1.5 pr-3 pl-0", column.className)}
				>
					{column.id === SYMBOL_COLUMN ? (
						<>
							<div className="truncate">
								<RowLink
									trade={trade}
									selection={selection}
									actions={actions}
								/>
								<BrokenRuleFlag trade={trade} />
							</div>
							<SecondLines trade={trade} accountOf={context.accountOf} />
						</>
					) : (
						column.cell(trade, context)
					)}
				</TableCell>
			))}
			<td className="w-1 min-w-1 md:w-4 md:min-w-4">
				<DuplicateTradeButton
					trade={trade}
					variant="ghost"
					size="icon"
					tabIndex={actions.focusId === trade.id ? 0 : -1}
					aria-label={`Duplicate ${trade.symbol} trade`}
					title="Duplicate"
					className="absolute top-1/2 right-0.5 z-1 hidden size-6 -translate-y-1/2 text-muted-foreground opacity-0 group-hover:opacity-100 hover:text-foreground focus-visible:opacity-100 md:inline-flex pointer-coarse:hidden"
				>
					<Copy className="size-3.5" />
				</DuplicateTradeButton>
			</td>
		</tr>
	);
}
