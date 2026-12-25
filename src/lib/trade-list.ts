import { format, isThisYear, parseISO } from "date-fns";
import { realizedAt } from "./analytics";
import { toDayKey, wallClock } from "./date";
import { type JournalSearch, journalSearchSchema } from "./journal-search";
import { type Trade, TradeStatus } from "./trade";
import { type DayClock, tradingDay } from "./trading-day";

export const TRADE_PAGE_SIZE = 50;
export const TRADE_COUNTS_LIMIT = 200;

/** Takes the page and the order out of a query that is about the trades alone. */
export const NO_PLACE = { page: undefined, sort: undefined, dir: undefined };

export const tradePage = (position: number) =>
	Math.ceil(position / TRADE_PAGE_SIZE);

/** The search params of the list that a trade was opened from. Empty for a direct link. */
export type TradeListSearch = Partial<JournalSearch>;

const LIST_KEYS = journalSearchSchema
	.omit({ intent: true, trade: true })
	.keyof().options;

/** The list of the search params, or null when the trade was not opened from a list. */
export function tradeListOf(search: TradeListSearch): JournalSearch | null {
	if (LIST_KEYS.every((key) => search[key] === undefined)) return null;
	const parsed = journalSearchSchema.safeParse(search);
	return parsed.success ? parsed.data : null;
}

/** Without the intent, because a trade page must not open the Log trade panel again on the way back. */
export const toTradeListSearch = (
	search: TradeListSearch,
): TradeListSearch => ({ ...search, intent: undefined, trade: undefined });

/** The link of a trade in the list, for the focus after its panel closes. */
export const rowLinkOf = (tradeId: number) =>
	document.querySelector<HTMLElement>(`[data-trade-link="${tradeId}"]`);

/** One day of the list. The numbers cover every page. */
export type ListDay = {
	count: number;
	/** Null when no trade of the day is closed. */
	netPnl: number | null;
	/** The part of `netPnl` from exits on earlier days. Null when there are none. */
	earlierPnl: number | null;
	isReviewed: boolean;
};

export const TradeGroupKind = {
	Open: "open",
	Pending: "pending",
	Day: "day",
} as const;
export type TradeGroupKind =
	(typeof TradeGroupKind)[keyof typeof TradeGroupKind];

export type TradeGroup = {
	/** The day, or the kind of a group without one. */
	key: string;
	kind: TradeGroupKind;
	trades: Trade[];
};

type DatedTrade = Pick<Trade, "status" | "entryDate" | "exitDate">;

/** The instant that decides the day of a trade: the exit when it is closed, as in Calendar. */
export const tradeDate = (trade: DatedTrade) =>
	new Date(
		trade.status === TradeStatus.Closed ? realizedAt(trade) : trade.entryDate,
	);

export const tradeDay = (trade: DatedTrade, clock: DayClock) =>
	tradingDay(tradeDate(trade), clock);

/** Each trade counts on the day of its own account. */
export type ClockOf = (trade: Pick<Trade, "portfolioId">) => DayClock;

function groupOf(trade: Trade, clockOf: ClockOf) {
	if (trade.status === TradeStatus.Open)
		return { kind: TradeGroupKind.Open, key: TradeGroupKind.Open };
	if (trade.status === TradeStatus.Pending)
		return { kind: TradeGroupKind.Pending, key: TradeGroupKind.Pending };
	return { kind: TradeGroupKind.Day, key: tradeDay(trade, clockOf(trade)) };
}

/** The rows of one page under their headings, in the order of the server. */
export function groupTrades(trades: Trade[], clockOf: ClockOf): TradeGroup[] {
	const groups: TradeGroup[] = [];
	for (const trade of trades) {
		const group = groupOf(trade, clockOf);
		const last = groups.at(-1);
		if (last?.key === group.key) last.trades.push(trade);
		else groups.push({ ...group, trades: [trade] });
	}
	return groups;
}

/** "Thu Dec 24", with the year when it is not this year. */
export function dayTitle(day: string) {
	const date = new Date(`${day}T00:00:00`);
	return format(date, isThisYear(date) ? "EEE MMM d" : "EEE MMM d, yyyy");
}

/** "Dec 24", with the year when it is not this year. The day is a `YYYY-MM-DD`. */
function shortDay(day: string, today: string) {
	const date = parseISO(day);
	return format(
		date,
		day.slice(0, 4) === today.slice(0, 4) ? "MMM d" : "MMM d, yyyy",
	);
}

export const timeText = (date: Date, { timeZone }: DayClock) =>
	wallClock(date, timeZone).time;

/** The date on the calendar, for a text that also has the time. */
export const compactDate = (date: Date, { timeZone }: DayClock) =>
	shortDay(toDayKey(date, timeZone), toDayKey(new Date(), timeZone));

/** The time alone for today, else the trading day alone. */
export function openedText(value: Date | string, clock: DayClock) {
	const date = new Date(value);
	const day = tradingDay(date, clock);
	const today = tradingDay(new Date(), clock);
	return day === today ? timeText(date, clock) : shortDay(day, today);
}
