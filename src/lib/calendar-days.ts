import { realizedAt } from "./analytics";
import { type ScopeSearch, scopeSearchSchema } from "./journal-search";
import { PeriodPreset } from "./period";
import type { Realization } from "./position";
import { ReviewKind } from "./review";
import { reviewPeriod } from "./review-period";
import type { RuleViolation } from "./risk-rule-compliance";
import { type TradeSide, TradeStatus } from "./trade";
import { TradeOutcome } from "./trade-outcome";
import { type DayClock, tradingDay } from "./trading-day";

export type CalendarTrade = {
	id: number;
	portfolioId: number;
	symbol: string;
	side: TradeSide;
	status: TradeStatus | null;
	netPnl: number | null;
	/** The row has the P&L of exits on a day before the final close. */
	isPartialExit?: boolean;
	/** The position closed on this day, and other exits count on earlier days. */
	isFinalExit?: boolean;
	/** The whole trade is a win. Only on the day it closed. */
	isWon?: boolean;
	/** When the row counts: its last exit on this day, or the entry of a trade that is not closed. */
	at: Date;
	/** The exits of this day, in order. */
	exits: Realization[];
	notes?: string | null;
};

export type CalendarDay = {
	/** Closed trades and partial exits. */
	netPnl: number;
	/** Closed and open trades. A partial exit is not a trade. */
	tradeCount: number;
	trades: CalendarTrade[];
};

export type CalendarTradeRow = Pick<
	CalendarTrade,
	"id" | "portfolioId" | "symbol" | "side" | "status" | "netPnl" | "notes"
> & {
	entryDate: Date;
	exitDate: Date | null;
	outcome: TradeOutcome;
	realizations?: Realization[];
};

type Range = { from: Date; to: Date };

const inRange = (at: Date, range: Range) => at >= range.from && at < range.to;

function place(
	days: Record<string, CalendarDay>,
	key: string,
	trade: CalendarTrade,
) {
	days[key] ??= { netPnl: 0, tradeCount: 0, trades: [] };
	days[key].netPnl += trade.netPnl ?? 0;
	if (!trade.isPartialExit) days[key].tradeCount += 1;
	days[key].trades.push(trade);
}

function placePosition(
	days: Record<string, CalendarDay>,
	{
		entryDate,
		exitDate,
		outcome,
		realizations = [],
		...trade
	}: CalendarTradeRow,
	range: Range,
	clock: DayClock,
) {
	const isClosed = trade.status === TradeStatus.Closed;
	if (!isClosed && inRange(entryDate, range))
		place(days, tradingDay(entryDate, clock), {
			...trade,
			netPnl: null,
			at: entryDate,
			exits: [],
		});
	const closeKey =
		isClosed && exitDate ? tradingDay(exitDate, clock) : undefined;
	const byDay = new Map<string, Realization[]>();
	let isSplit = false;
	for (const exit of realizations) {
		const key = tradingDay(exit.at, clock);
		if (key !== closeKey) isSplit = true;
		if (inRange(exit.at, range))
			byDay.set(key, [...(byDay.get(key) ?? []), exit]);
	}
	for (const [key, exits] of byDay) {
		const isFinal = key === closeKey;
		place(days, key, {
			...trade,
			netPnl: exits.reduce((sum, exit) => sum + exit.amount, 0),
			at: exits[exits.length - 1].at,
			exits,
			...(isFinal
				? { isWon: outcome === TradeOutcome.Win, isFinalExit: isSplit }
				: { isPartialExit: true }),
		});
	}
}

/** Uses the dashboard rule. The range is half-open, so a month boundary never counts a trade twice. */
export function groupTradesByDay(
	rows: CalendarTradeRow[],
	range: Range,
	clock: DayClock,
): Record<string, CalendarDay> {
	const days: Record<string, CalendarDay> = {};
	for (const row of rows) {
		if (row.realizations) {
			placePosition(days, row, range, clock);
			continue;
		}
		const { entryDate, exitDate, outcome, ...trade } = row;
		const isClosed = trade.status === TradeStatus.Closed;
		const at = isClosed ? realizedAt({ entryDate, exitDate }) : entryDate;
		if (!inRange(at, range)) continue;
		const netPnl = isClosed ? trade.netPnl : null;
		place(days, tradingDay(at, clock), {
			...trade,
			netPnl,
			at,
			exits: netPnl === null ? [] : [{ at, amount: netPnl }],
			...(isClosed && { isWon: outcome === TradeOutcome.Win }),
		});
	}
	return days;
}

/** The same days of several accounts together. */
export function mergeDays(accounts: Record<string, CalendarDay>[]) {
	const [first = {}] = accounts;
	if (accounts.length < 2) return first;
	const days: Record<string, CalendarDay> = {};
	for (const [key, day] of accounts.flatMap((own) => Object.entries(own))) {
		const known = days[key];
		days[key] = known
			? {
					netPnl: known.netPnl + day.netPnl,
					tradeCount: known.tradeCount + day.tradeCount,
					trades: [...known.trades, ...day.trades],
				}
			: day;
	}
	return days;
}

/** One bar of the period strip. `netPnl` is null when nothing closed on that day. */
export type DailyResult = { tradeCount: number; netPnl: number | null };

export type DailyResults = Record<string, DailyResult>;

/** False for a day with only open or pending trades. */
export const hasResult = (day: Pick<CalendarDay, "trades"> | undefined) =>
	!!day?.trades.some((trade) => trade.netPnl !== null);

export const toDailyResults = (
	days: Record<string, CalendarDay>,
): DailyResults =>
	Object.fromEntries(
		Object.entries(days).map(([key, { tradeCount, netPnl, trades }]) => [
			key,
			{
				tradeCount,
				netPnl: hasResult({ trades }) ? netPnl : null,
			},
		]),
	);

const plural = (count: number, word: string) =>
	`${count} ${word}${count === 1 ? "" : "s"}`;

/** For example "2 trades" or "1 trade, 1 partial exit". */
export function dayActivityLabel(day: CalendarDay) {
	const partialExits = day.trades.length - day.tradeCount;
	const parts = [
		day.tradeCount > 0 || partialExits === 0
			? plural(day.tradeCount, "trade")
			: "",
		partialExits > 0 ? plural(partialExits, "partial exit") : "",
	];
	return parts.filter(Boolean).join(", ");
}

/** For example "2 trades, 1 won". */
export function daySummaryLabel(day: CalendarDay) {
	const won = day.trades.filter((trade) => trade.isWon).length;
	const isClosed = day.trades.some((trade) => trade.isWon !== undefined);
	return isClosed
		? `${dayActivityLabel(day)}, ${won} won`
		: dayActivityLabel(day);
}

/** Exits on different days count apart here, but Trades counts the position once. */
export const hasSplitPosition = (days: Record<string, CalendarDay>) =>
	Object.values(days).some((day) =>
		day.trades.some((trade) => trade.isPartialExit || trade.isFinalExit),
	);

export const dayOfWeek = (day: string) =>
	new Date(`${day}T00:00:00Z`).getUTCDay();

const WEEK_LENGTH = 7;

export const isWeekend = (weekday: number) => weekday === 0 || weekday === 6;

/** The columns of the month, as days of the week (0 is Sunday). */
export const monthColumns = (weekStartsOn: number, hasWeekend: boolean) =>
	Array.from(
		{ length: WEEK_LENGTH },
		(_, index) => (weekStartsOn + index) % WEEK_LENGTH,
	).filter((weekday) => hasWeekend || !isWeekend(weekday));

export const monthDays = (year: number, month: number) =>
	Array.from(
		{ length: new Date(Date.UTC(year, month, 0)).getUTCDate() },
		(_, index) =>
			new Date(Date.UTC(year, month - 1, index + 1)).toISOString().slice(0, 10),
	);

/** One row of the month. A cell is null outside the month. */
export type MonthWeek = { days: string[]; cells: (string | null)[] };

/** The weeks of a month. A week with no day in a visible column is left out. */
export function monthWeeks(
	year: number,
	month: number,
	weekStartsOn: number,
	columns: number[],
): MonthWeek[] {
	const weeks = new Map<string, string[]>();
	for (const day of monthDays(year, month)) {
		const { periodStart } = reviewPeriod(day, ReviewKind.Weekly, weekStartsOn);
		weeks.set(periodStart, [...(weeks.get(periodStart) ?? []), day]);
	}
	return [...weeks.values()]
		.map((days) => ({
			days,
			cells: columns.map(
				(weekday) => days.find((day) => dayOfWeek(day) === weekday) ?? null,
			),
		}))
		.filter(({ cells }) => cells.some(Boolean));
}

export type DaysTotal = { netPnl: number; resultDays: number };

/** The result of some days, and how many of them have one. */
export function totalOfDays(
	data: Record<string, CalendarDay>,
	days: string[],
): DaysTotal {
	const results = days.map((day) => data[day]).filter(hasResult);
	return {
		netPnl: results.reduce((sum, day) => sum + day.netPnl, 0),
		resultDays: results.length,
	};
}

const TINT_MIN = 5;
const TINT_MAX = 18;
const TINT_EVEN = 12;

/** The strength of the tint in percent: the largest day of the month has the most. Without it, each day has the same. */
export function tintPercent(netPnl: number, largest: number | null) {
	if (largest === null) return TINT_EVEN;
	if (!largest) return TINT_MIN;
	const share = Math.min(1, Math.abs(netPnl) / largest);
	return Math.round(TINT_MIN + (TINT_MAX - TINT_MIN) * share);
}

export type CurvePoint = { minute: number; total: number };

/** The result through one day: a step at each exit. */
export function dayCurve(day: CalendarDay, minuteOf: (at: Date) => number) {
	let total = 0;
	return day.trades
		.flatMap((trade) => trade.exits)
		.sort((a, b) => a.at.getTime() - b.at.getTime())
		.map(({ at, amount }): CurvePoint => {
			total += amount;
			return { minute: minuteOf(at), total };
		});
}

/** The day to show first: the last day with trades, else today, else the first day. */
export function defaultDay(
	data: Record<string, CalendarDay>,
	days: string[],
	today: string,
) {
	const active = days.filter((day) => data[day]?.trades.length);
	if (active.length) return active[active.length - 1];
	return days.includes(today) ? today : days[0];
}

export type RuleBreak = Pick<
	RuleViolation,
	"kind" | "limit" | "actual" | "tradeId" | "version" | "dayKey"
> & { portfolioId: number };

export type RuleBreaks = Record<string, RuleBreak[]>;

/** Uses the day of the calendar, so a flag stands on the day of the trade or the exit that broke the rule. */
export function ruleBreaksByDay(
	violations: RuleViolation[],
	clock: DayClock,
	portfolioId: number,
) {
	const days: RuleBreaks = {};
	for (const violation of violations) {
		const { kind, limit, actual, tradeId, version, dayKey } = violation;
		const key = tradingDay(new Date(violation.at), clock);
		days[key] = [
			...(days[key] ?? []),
			{ kind, limit, actual, tradeId, version, dayKey, portfolioId },
		];
	}
	return days;
}

export function mergeBreaks(accounts: RuleBreaks[]) {
	const days: RuleBreaks = {};
	for (const [key, breaks] of accounts.flatMap((own) => Object.entries(own)))
		days[key] = [...(days[key] ?? []), ...breaks];
	return days;
}

/** The address of Trades for some days, with the filters of the page. The days are the first and the last. */
export const tradesOfDays = (
	search: ScopeSearch,
	from: string,
	to: string,
): ScopeSearch => ({
	...scopeSearchSchema.parse(search),
	period: PeriodPreset.Custom,
	dateFrom: from,
	dateTo: to,
});
