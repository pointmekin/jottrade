import type { EquityPoint, TradeRecord } from "./analytics";
import { roundCents } from "./currency";
import { isWeekdayKey, nextDayKey } from "./date";
import { splitByOutcome } from "./group-summary";
import type { DayRange } from "./period-strip";
import { TradeStatus } from "./trade";
import type { Counted } from "./trade-outcome";

/** Below this many eligible days a Sharpe ratio is noise. */
export const MIN_SHARPE_DAYS = 20;
const WEEKDAY_TRADING_DAYS = 252;
const CALENDAR_DAYS = 365;
const HOUR_MS = 3_600_000;

export type SharpeResult = { value: number | null; days: number };

export type Drawdown = {
	dollars: number;
	percent: number | null;
	/** From the day of the high to the day of the low. Null without a fall. */
	dollarDays: DayRange | null;
	/** Null without a percent. */
	percentDays: DayRange | null;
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

type Day = { date: string; balance: number; pnl: number; cashFlow: number };

const daysOf = (curve: EquityPoint[]): Day[] =>
	curve.slice(1).map(({ date, balance, performance }, i) => {
		const pnl = performance - curve[i].performance;
		const cashFlow = roundCents(balance - curve[i].balance - pnl);
		return { date, balance, pnl, cashFlow };
	});

function deepestAmount(start: string, days: Day[]) {
	let high = start;
	let fall = 0;
	let dollars = 0;
	let dollarDays: DayRange | null = null;
	for (const { date, pnl } of days) {
		fall = roundCents(Math.max(0, fall - pnl));
		if (fall === 0) high = date;
		if (fall > dollars) {
			dollars = fall;
			dollarDays = { from: high, to: date };
		}
	}
	return { dollars, dollarDays };
}

/** The share of the balance that stays after a withdrawal. */
const shareKept = (before: number, after: number) =>
	before > 0 ? Math.max(0, after) / before : 0;

/**
 * The fall as a percent of its high, on each day with a loss. In a day, a deposit
 * counts before the result and a withdrawal after it. A withdrawal takes the
 * same share from the balance and from the fall, so no cash flow raises a percent.
 */
function fallPercents(start: EquityPoint, days: Day[]) {
	let high = start.date;
	let fall = 0;
	return days.flatMap(({ date, balance, pnl, cashFlow }) => {
		fall = roundCents(Math.max(0, fall - pnl));
		if (fall === 0) high = date;
		const beforeWithdrawal = balance - Math.min(0, cashFlow);
		const highBalance = beforeWithdrawal + fall;
		const found =
			pnl < 0 && fall > 0 && highBalance > 0
				? [
						{
							percent: roundCents((fall / highBalance) * 100),
							from: high,
							to: date,
						},
					]
				: [];
		if (cashFlow < 0) {
			fall = roundCents(fall * shareKept(beforeWithdrawal, balance));
			if (fall === 0) high = date;
		}
		return found;
	});
}

/**
 * The deepest fall in money and the deepest in percent, which can be two falls.
 * Before the first recorded deposit the highs are only profits, so a fall from
 * that time has a percent only when it is the deepest in money. That one also
 * wins when two percents are equal. Points must be sorted by date.
 */
export function computeMaxDrawdown(
	curve: EquityPoint[],
	firstDepositDay: string | null,
): Drawdown {
	const [start] = curve;
	const days = daysOf(curve);
	const amount = deepestAmount(start?.date, days);
	if (!amount.dollarDays) return { ...amount, percent: 0, percentDays: null };

	const lowDay = amount.dollarDays.to;
	const candidates = fallPercents(start, days).filter(
		({ to }) =>
			to === lowDay || (firstDepositDay !== null && to >= firstDepositDay),
	);
	if (!candidates.length)
		return { ...amount, percent: null, percentDays: null };
	const { percent, from, to } = candidates.reduce(
		(worst, item) => (item.percent > worst.percent ? item : worst),
		candidates.find((item) => item.to === lowDay) ?? candidates[0],
	);
	return {
		...amount,
		percent,
		percentDays: { from, to },
	};
}

export function computePayoffRatio(trades: Counted[]): PayoffRatio {
	const split = splitByOutcome(trades);
	const wins = split.wins.map((t) => t.netPnl);
	const losses = split.losses.map((t) => t.netPnl);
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
