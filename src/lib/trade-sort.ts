import { z } from "zod";
import { tradeFilterSchema } from "./analysis-scope";

export const TradeSortField = {
	/** Open trades, then pending ones, then the days: closed trades by exit, as in Calendar. */
	Day: "day",
	EntryDate: "entryDate",
	ScopeDate: "scopeDate",
	Symbol: "symbol",
	NetPnl: "netPnl",
	ReturnPercent: "returnPercent",
} as const;

export type TradeSortField =
	(typeof TradeSortField)[keyof typeof TradeSortField];

export const SortDirection = { Asc: "asc", Desc: "desc" } as const;

export type SortDirection = (typeof SortDirection)[keyof typeof SortDirection];

export const tradeSortSchema = z.object({
	sort: z.enum(TradeSortField).default(TradeSortField.Day),
	dir: z.enum(SortDirection).default(SortDirection.Desc),
});

export type TradeSort = z.infer<typeof tradeSortSchema>;

export const sortedTradeFilterSchema = tradeFilterSchema.extend(
	tradeSortSchema.shape,
);

/** Only this order has day headings. */
export const isDaySort = ({ sort }: TradeSort) => sort === TradeSortField.Day;

const NEWEST_FIRST = {
	[SortDirection.Asc]: "oldest first",
	[SortDirection.Desc]: "newest first",
};
const LARGEST_FIRST = {
	[SortDirection.Asc]: "smallest first",
	[SortDirection.Desc]: "largest first",
};

export const TRADE_SORT_TEXT: Record<
	TradeSortField,
	{ label: string; order: Record<SortDirection, string> }
> = {
	[TradeSortField.Day]: { label: "day", order: NEWEST_FIRST },
	[TradeSortField.EntryDate]: { label: "time opened", order: NEWEST_FIRST },
	[TradeSortField.ScopeDate]: { label: "time closed", order: NEWEST_FIRST },
	[TradeSortField.Symbol]: {
		label: "symbol",
		order: { [SortDirection.Asc]: "A to Z", [SortDirection.Desc]: "Z to A" },
	},
	[TradeSortField.NetPnl]: { label: "result", order: LARGEST_FIRST },
	[TradeSortField.ReturnPercent]: {
		label: "price return",
		order: LARGEST_FIRST,
	},
};

/** "result, largest first" */
export const describeTradeSort = ({ sort, dir }: TradeSort) =>
	`${TRADE_SORT_TEXT[sort].label}, ${TRADE_SORT_TEXT[sort].order[dir]}`;

/** A new column starts A to Z for symbols and newest or largest first otherwise; the same column flips. */
export function nextTradeSort(current: TradeSort, field: TradeSortField) {
	if (current.sort === field)
		return {
			sort: field,
			dir:
				current.dir === SortDirection.Desc
					? SortDirection.Asc
					: SortDirection.Desc,
		};
	return {
		sort: field,
		dir:
			field === TradeSortField.Symbol ? SortDirection.Asc : SortDirection.Desc,
	};
}
