import type { EquityPoint, TradeRecord } from "./analytics";
import { roundCents } from "./currency";
import { isWeekdayKey, nextDayKey } from "./date";
import { TradeStatus } from "./trade";

/** Below this many eligible days a Sharpe ratio is noise. */
export const MIN_SHARPE_DAYS = 20;
const WEEKDAY_TRADING_DAYS = 252;
const CALENDAR_DAYS = 365;
const HOUR_MS = 3_600_000;

export type SharpeResult = { value: number | null; days: number };

/** The day of the high and the day of the low, as day keys. */
export type FallDays = { from: string; to: string };

export type Drawdown = {
	dollars: number;
	percent: number | null;
	/** Null without a fall. */
	dollarDays: FallDays | null;
	/** Null without a percent. */
	percentDays: FallDays | null;
};

export type HoldTime = { hours: number | null; withoutExit: number };

export type PayoffRatio = {
	ratio: number | null;
	avgWin: number | null;
	avgLoss: number | null;
	wins: number;
	losses: number;
};

export type AccountReturn = {
	percent: number | null;
	balanceAtEntry: number;
};

const mean = (values: number[]) =>
	values.reduce((a, b) => a + b, 0) / values.length;

function idleWeekdays(after: string, before: string): number[] {
	const zeros: number[] = [];
	for (let day = nextDayKey(after); day < before; day = nextDayKey(day)) {
		if (isWeekdayKey(day)) zeros.push(0);
	}
	return zeros;
}

/** A day's return is its trading P&L over the capital at its start: the previous balance plus same-day cash flows. */
function dailyReturns(curve: EquityPoint[], endDay?: string): number[] {
	const returns: number[] = [];
	for (let i = 1; i < curve.length; i++) {
		const previous = curve[i - 1];
		const point = curve[i];
		if (previous.balance > 0) {
			returns.push(...idleWeekdays(previous.date, point.date));
		}
		const pnl = point.performance - previous.performance;
		const capital = point.balance - pnl;
		const isIdleWeekend = pnl === 0 && !isWeekdayKey(point.date);
		if (capital > 0 && !isIdleWeekend) returns.push(pnl / capital);
	}
	const last = curve.at(-1);
	if (endDay && last && last.balance > 0) {
		returns.push(...idleWeekdays(last.date, nextDayKey(endDay)));
	}
	return returns;
}

/** A result on a weekend day means that the account trades all seven days. */
const daysPerYear = (curve: EquityPoint[]) =>
	curve.some(
		({ date, performance }, i) =>
			i > 0 && performance !== curve[i - 1].performance && !isWeekdayKey(date),
	)
		? CALENDAR_DAYS
		: WEEKDAY_TRADING_DAYS;

/** Realized-P&L Sharpe: risk-free rate 0, sample standard deviation, √252 or √365. Points must be sorted by date. */
export function computeSharpe(
	curve: EquityPoint[],
	endDay?: string,
): SharpeResult {
	const returns = dailyReturns(curve, endDay);
	const days = returns.length;
	if (days < MIN_SHARPE_DAYS) return { value: null, days };

	const average = mean(returns);
	const variance =
		returns.reduce((acc, r) => acc + (r - average) ** 2, 0) / (days - 1);
	const stddev = Math.sqrt(variance);
	if (stddev === 0) return { value: null, days };
	return {
		value: (average / stddev) * Math.sqrt(daysPerYear(curve)),
		days,
	};
}

/** The share of the balance that stays after a withdrawal. A deposit takes nothing away. */
function shareKept(balance: number, cashFlow: number): number {
	if (cashFlow >= 0) return 1;
	return balance > 0 ? Math.max(0, balance + cashFlow) / balance : 0;
}

/**
 * The deepest fall in money and the deepest in percent, which can be two falls.
 * A day has its result after its cash flows. A withdrawal takes the same share
 * from the balance and from the fall behind the percent, so no cash flow raises
 * that percent. Points must be sorted by date.
 */
export function computeMaxDrawdown(curve: EquityPoint[]): Drawdown {
	const worst: Drawdown = {
		dollars: 0,
		percent: 0,
		dollarDays: null,
		percentDays: null,
	};
	let fall = 0;
	let fallForPercent = 0;
	let high = curve[0]?.date;
	let highForPercent = high;
	let deepestShare = 0;
	for (let i = 1; i < curve.length; i++) {
		const previous = curve[i - 1];
		const { date, balance, performance } = curve[i];
		const pnl = performance - previous.performance;
		const cashFlow = balance - previous.balance - pnl;
		const kept = shareKept(previous.balance, roundCents(cashFlow));
		fall = roundCents(Math.max(0, fall - pnl));
		fallForPercent = roundCents(Math.max(0, fallForPercent * kept - pnl));
		if (fall === 0) high = date;
		if (fallForPercent === 0) highForPercent = date;
		if (pnl >= 0) continue;

		if (fall > worst.dollars) {
			worst.dollars = fall;
			worst.dollarDays = { from: high, to: date };
		}
		const highBalance = balance + fallForPercent;
		const share = highBalance > 0 ? fallForPercent / highBalance : 0;
		if (share > deepestShare) {
			deepestShare = share;
			worst.percentDays = { from: highForPercent, to: date };
		}
	}
	const isUnavailable = worst.dollars > 0 && deepestShare === 0;
	worst.percent = isUnavailable ? null : roundCents(deepestShare * 100);
	return worst;
}

export function computePayoffRatio(trades: TradeRecord[]): PayoffRatio {
	const wins = trades.filter((t) => t.netPnl > 0).map((t) => t.netPnl);
	const losses = trades.filter((t) => t.netPnl < 0).map((t) => t.netPnl);
	const avgWin = wins.length ? mean(wins) : null;
	const avgLoss = losses.length ? Math.abs(mean(losses)) : null;
	return {
		ratio: avgWin !== null && avgLoss ? avgWin / avgLoss : null,
		avgWin,
		avgLoss,
		wins: wins.length,
		losses: losses.length,
	};
}

/** A trade without an exit time has no known duration, so it is counted and left out. */
export function computeAvgHoldTime(trades: TradeRecord[]): HoldTime {
	const hours = trades.flatMap(({ entryDate, exitDate }) =>
		exitDate ? [(exitDate.getTime() - entryDate.getTime()) / HOUR_MS] : [],
	);
	return {
		hours: hours.length ? mean(hours) : null,
		withoutExit: trades.length - hours.length,
	};
}

/** The balance at entry is every cash flow and closed trade realized before the entry time. */
export function computeAccountReturn(
	trade: Pick<TradeRecord, "status" | "netPnl">,
	balanceAtEntry: number,
): AccountReturn {
	const isAvailable = trade.status === TradeStatus.Closed && balanceAtEntry > 0;
	return {
		percent: isAvailable ? (trade.netPnl / balanceAtEntry) * 100 : null,
		balanceAtEntry,
	};
}
