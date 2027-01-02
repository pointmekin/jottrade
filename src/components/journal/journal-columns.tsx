import type { ReactNode } from "react";
import { ResultBar } from "@/components/insights/result-bar";
import { MetricLabel } from "@/components/metric-label";
import { TagList } from "@/components/tags/tag-chip";
import { useMoney } from "@/hooks/use-money";
import type { BarScale } from "@/lib/bar-scale";
import { toNumber } from "@/lib/journal-format";
import { formatQuantity } from "@/lib/position";
import { type Trade, TradeStatus } from "@/lib/trade";
import { compactDate, openedText, timeText, tradeDate } from "@/lib/trade-list";
import { calculateRealizedR } from "@/lib/trade-risk";
import { isDaySort, type TradeSort, TradeSortField } from "@/lib/trade-sort";
import { heldText, rText } from "@/lib/trade-story";
import type { DayClock } from "@/lib/trading-day";
import { cn } from "@/lib/utils";
import { NoteLine, Price, ResultCell } from "./journal-cells";
import { ReviewMark } from "./review-mark";

/** The name of the account of a trade. */
export type AccountOf = (
	trade: Pick<Trade, "portfolioId">,
) => string | undefined;

export type ListContext = {
	currency: string;
	sort: TradeSort;
	/** Of the account of the trade. */
	clock: DayClock;
	accountOf?: AccountOf;
	/** One zero line for the R bars of all rows. */
	rScale: BarScale;
	/** The extra columns take the room of the long bars. */
	hasMoreColumns: boolean;
};

export type TradeColumn = {
	id: string;
	header: ReactNode;
	/** For the heading and the cells. */
	className?: string;
	/** The order that a press on the heading gives. */
	sort?: TradeSortField;
	sortLabel?: string;
	isExtra?: boolean;
	cell: (trade: Trade, context: ListContext) => ReactNode;
};

/** The room where every column fits. A narrower list puts the strategy and the note under the symbol. */
const WIDE_ONLY = "hidden @2xl:table-cell";
const NUMBER = "text-right tabular-nums";
const EXTRA = `${WIDE_ONLY} ${NUMBER}`;

function TimeCell({
	trade,
	sort,
	clock,
}: {
	trade: Trade;
	sort: TradeSort;
	clock: DayClock;
}) {
	const isClosed = trade.status === TradeStatus.Closed;
	if (isDaySort(sort))
		return isClosed
			? timeText(tradeDate(trade), clock)
			: openedText(trade.entryDate, clock);
	const date =
		sort.sort === TradeSortField.EntryDate
			? new Date(trade.entryDate)
			: tradeDate(trade);
	return (
		<>
			{compactDate(date, clock)}
			<span className="hidden @2xl:inline">, {timeText(date, clock)}</span>
		</>
	);
}

/** A bar and its number in one line. Without room for both, a thin bar goes below the number. */
function RCell({
	trade,
	context: { currency, rScale, hasMoreColumns },
}: {
	trade: Trade;
	context: ListContext;
}) {
	const value = calculateRealizedR(trade, currency);
	if (value === null) return null;
	return (
		<span
			className={cn(
				"flex flex-col items-end gap-0.5",
				!hasMoreColumns && "@4xl:flex-row-reverse @4xl:items-center @4xl:gap-3",
			)}
		>
			<span className="min-w-10">{rText(value)}</span>
			<span
				className={cn(
					"h-1.5 w-14 overflow-hidden *:-mt-[3px]",
					!hasMoreColumns && "@4xl:h-3 @4xl:w-36 @4xl:*:mt-0 @5xl:w-52",
				)}
			>
				<ResultBar value={value} scale={rScale} isThick />
			</span>
		</span>
	);
}

/** Only a closed trade waits for a review. An open one can still have one. */
function ReviewCell({ trade }: { trade: Trade }) {
	const isReviewed = Boolean(trade.isReviewed);
	if (!isReviewed && trade.status !== TradeStatus.Closed) return null;
	return (
		<span className="pointer-events-none inline-flex align-middle">
			<ReviewMark isReviewed={isReviewed} />
			<span className="sr-only">
				{isReviewed ? "Reviewed" : "Not reviewed"}
			</span>
		</span>
	);
}

function Fees({ trade, currency }: { trade: Trade; currency: string }) {
	const { formatMoney } = useMoney();
	const fees = toNumber(trade.fees);
	return fees ? formatMoney(fees, currency) : null;
}

export const TIME_COLUMN = "time";
export const RESULT_COLUMN = "result";
export const SYMBOL_COLUMN = "symbol";
const ACCOUNT_COLUMN = "account";

/** In the order of a ledger: when and what, then the words, then the money. The extra columns come last, so they never push the result out of view. The symbol cell is the link of the row, so the row builds it. */
const COLUMNS: TradeColumn[] = [
	{
		id: TIME_COLUMN,
		header: "Time",
		className: "text-muted-foreground tabular-nums @2xl:w-16",
		cell: (trade, { sort, clock }) => (
			<TimeCell trade={trade} sort={sort} clock={clock} />
		),
	},
	{
		id: SYMBOL_COLUMN,
		header: "Symbol",
		className: "w-full max-w-0 @2xl:w-auto @2xl:max-w-44 @5xl:max-w-64",
		sort: TradeSortField.Symbol,
		sortLabel: "symbol",
		cell: () => null,
	},
	{
		id: ACCOUNT_COLUMN,
		header: "Account",
		className: `${WIDE_ONLY} max-w-36 truncate text-muted-foreground`,
		cell: (trade, { accountOf }) => accountOf?.(trade),
	},
	{
		id: "strategy",
		header: "Strategy",
		className: `${WIDE_ONLY} max-w-32 truncate @5xl:max-w-44 text-muted-foreground`,
		cell: (trade) => trade.strategyName,
	},
	{
		id: "note",
		header: "Your note",
		className: `${WIDE_ONLY} w-1/2 min-w-40 max-w-0`,
		cell: (trade) => <NoteLine trade={trade} />,
	},
	{
		id: "review",
		header: "Reviewed",
		className: "w-9 text-center",
		cell: (trade) => <ReviewCell trade={trade} />,
	},
	{
		id: "r",
		header: "R",
		className: `${NUMBER} text-muted-foreground`,
		cell: (trade, context) => <RCell trade={trade} context={context} />,
	},
	{
		id: RESULT_COLUMN,
		header: "Result",
		className: NUMBER,
		sort: TradeSortField.NetPnl,
		sortLabel: "result",
		cell: (trade, { currency }) => (
			<ResultCell trade={trade} currency={currency} />
		),
	},
	{
		id: "size",
		header: "Size",
		className: EXTRA,
		isExtra: true,
		cell: ({ quantity }) => quantity && formatQuantity(Number(quantity)),
	},
	{
		id: "entry",
		header: "Entry",
		className: EXTRA,
		isExtra: true,
		cell: (trade) => <Price value={trade.entryPrice} symbol={trade.symbol} />,
	},
	{
		id: "exit",
		header: "Exit",
		className: EXTRA,
		isExtra: true,
		cell: (trade) => <Price value={trade.exitPrice} symbol={trade.symbol} />,
	},
	{
		id: "held",
		header: "Held",
		className: EXTRA,
		isExtra: true,
		cell: (trade) => heldText(trade.entryDate, trade.exitDate),
	},
	{
		id: "fees",
		header: "Fees",
		className: EXTRA,
		isExtra: true,
		cell: (trade, { currency }) => <Fees trade={trade} currency={currency} />,
	},
	{
		id: "return",
		header: (
			<MetricLabel label="Price return" className="text-faint">
				<p>
					The move from entry to exit as a percent of the entry price. It is
					positive when the price moved in the trade direction.
				</p>
				<p>
					Fees, leverage, swaps and currency conversion are not in it. The trade
					page also shows the account return.
				</p>
			</MetricLabel>
		),
		className: EXTRA,
		isExtra: true,
		sort: TradeSortField.ReturnPercent,
		sortLabel: "price return",
		cell: ({ returnPercent }) =>
			returnPercent && `${Number(returnPercent).toFixed(2)}%`,
	},
	{
		id: "tags",
		header: "Tags",
		className: WIDE_ONLY,
		isExtra: true,
		cell: (trade) => <TagList tags={trade.tags} />,
	},
];

export const tradeColumns = (hasMoreColumns: boolean, hasAccount = false) =>
	COLUMNS.filter(
		({ id, isExtra }) =>
			(hasMoreColumns || !isExtra) && (hasAccount || id !== ACCOUNT_COLUMN),
	);
