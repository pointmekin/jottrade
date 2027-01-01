import { AccountEntryKind } from "./account-entry";
import { roundCents } from "./currency";
import { previousDayKey } from "./date";
import { summarizeGroup } from "./group-summary";
import type { Realization } from "./position";
import { TradeStatus } from "./trade";
import type { Counted, TradeOutcome } from "./trade-outcome";
import { type DayClock, tradingDay, UTC_DAY } from "./trading-day";

/** A deposit is positive and a withdrawal is negative. */
export type CashFlow = {
	occurredAt: Date;
	amount: number;
	kind?: string;
};

/** `null` on a side means unbounded. */
export type DateRange = {
	from: Date | null;
	to: Date | null;
};

export type TradeRecord = {
	status: string | null;
	entryDate: Date;
	exitDate: Date | null;
	netPnl: number;
	/** The exit fills of a position with fills. Absent for a single-fill trade. */
	realizations?: Realization[];
};

/** A trade that can count as a win, a loss or breakeven. */
export type OutcomeRecord = TradeRecord & { outcome: TradeOutcome };

/** `balance` is cash. `performance` is trading P&L since the window opened, without deposits and withdrawals. */
export type EquityPoint = {
	date: string;
	balance: number;
	performance: number;
};

type BalanceStats = {
	openingBalance: number;
	netDeposits: number;
	totalBalance: number;
	totalPnL: number;
	activeTrades: number;
};

export type TradeStats = BalanceStats & {
	winRate: number | null;
	neededWinRate: number | null;
	profitFactor: number | null;
	totalTrades: number;
	winningTrades: number;
	losingTrades: number;
	breakevenTrades: number;
};

type DailyAmounts = Map<string, number>;

const UNBOUNDED: DateRange = { from: null, to: null };

const isBefore = (date: Date, from: Date | null) =>
	from !== null && date.getTime() < from.getTime();

const isAfter = (date: Date, to: Date | null) =>
	to !== null && date.getTime() > to.getTime();

export const finite = (value: number) => (Number.isFinite(value) ? value : 0);

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

function addToDay(amounts: DailyAmounts, day: string, amount: number) {
	amounts.set(day, (amounts.get(day) ?? 0) + amount);
}

/** A closed trade without an exit time is realized at entry. */
export function realizedAt(
	trade: Pick<TradeRecord, "entryDate" | "exitDate">,
): Date {
	return trade.exitDate ?? trade.entryDate;
}

/** The cash P&L of a trade: each exit fill on its own time, or the net P&L at the close. */
export function cashRealizations(trade: TradeRecord): Realization[] {
	if (trade.realizations) return trade.realizations;
	if (trade.status !== TradeStatus.Closed) return [];
	return [{ at: realizedAt(trade), amount: trade.netPnl }];
}

export function closedTradesInRange<T extends TradeRecord>(
	records: T[],
	range: DateRange = UNBOUNDED,
): T[] {
	return records.filter((trade) => {
		if (trade.status !== TradeStatus.Closed) return false;
		const at = realizedAt(trade);
		return !isBefore(at, range.from) && !isAfter(at, range.to);
	});
}

/** The first trading day with a recorded deposit in the whole history, whatever the period is. */
export function firstDepositDay(cashFlows: CashFlow[], clock: DayClock) {
	const times = cashFlows
		.filter(
			({ kind, amount }) => kind !== AccountEntryKind.Adjustment && amount > 0,
		)
		.map(({ occurredAt }) => occurredAt.getTime());
	return times.length ? tradingDay(new Date(Math.min(...times)), clock) : null;
}

/** Broker adjustments (swaps, dividends) are trading P&L. Deposits and withdrawals are not. */
function bucketCashFlows(
	cashFlows: CashFlow[],
	range: DateRange,
	clock: DayClock,
) {
	const buckets = {
		carried: 0,
		netDeposits: 0,
		adjustments: 0,
		depositsByDay: new Map<string, number>(),
		adjustmentsByDay: new Map<string, number>(),
	};
	for (const flow of cashFlows) {
		const amount = finite(flow.amount);
		if (isAfter(flow.occurredAt, range.to)) continue;
		if (isBefore(flow.occurredAt, range.from)) {
			buckets.carried += amount;
			continue;
		}
		const day = tradingDay(flow.occurredAt, clock);
		if (flow.kind === AccountEntryKind.Adjustment) {
			buckets.adjustments += amount;
			addToDay(buckets.adjustmentsByDay, day, amount);
		} else {
			buckets.netDeposits += amount;
			addToDay(buckets.depositsByDay, day, amount);
		}
	}
	return buckets;
}

function buildEquityCurve(
	openingBalance: number,
	tradePnlByDay: DailyAmounts,
	adjustmentsByDay: DailyAmounts,
	depositsByDay: DailyAmounts,
): EquityPoint[] {
	const days = [
		...new Set([
			...tradePnlByDay.keys(),
			...adjustmentsByDay.keys(),
			...depositsByDay.keys(),
		]),
	].sort((a, b) => a.localeCompare(b));
	if (days.length === 0) return [];

	let balance = openingBalance;
	let performance = 0;
	const curve: EquityPoint[] = [
		{
			date: previousDayKey(days[0]),
			balance: roundCents(openingBalance),
			performance: 0,
		},
	];
	for (const day of days) {
		const tradingPnl =
			(tradePnlByDay.get(day) ?? 0) + (adjustmentsByDay.get(day) ?? 0);
		performance += tradingPnl;
		balance += tradingPnl + (depositsByDay.get(day) ?? 0);
		curve.push({
			date: day,
			balance: roundCents(balance),
			performance: roundCents(performance),
		});
	}
	return curve;
}

/** The figures that come from the results alone, for one account or for several together. */
export function countResults(trades: Counted[]) {
	const group = summarizeGroup(trades);
	// By the sign of the result and not by the outcome: a breakeven trade still paid its fees.
	const pnls = trades.map(({ netPnl }) => netPnl);
	const grossProfit = sum(pnls.filter((pnl) => pnl > 0));
	const grossLoss = -sum(pnls.filter((pnl) => pnl < 0));
	return {
		winRate: group.winRate,
		neededWinRate: group.neededWinRate,
		profitFactor: grossLoss > 0 ? grossProfit / grossLoss : null,
		totalTrades: group.count,
		winningTrades: group.wins,
		losingTrades: group.losses,
		breakevenTrades: group.breakeven,
	};
}

const countIn = (records: OutcomeRecord[], range: DateRange) =>
	countResults(
		closedTradesInRange(records, range).map(({ netPnl, outcome }) => ({
			netPnl: finite(netPnl),
			outcome,
		})),
	);

/** The balance and the result, and how many trades won. */
export function summarizeTrades(
	records: OutcomeRecord[],
	cashFlows: CashFlow[] = [],
	range: DateRange = UNBOUNDED,
	clock: DayClock = UTC_DAY,
) {
	const { stats, ...balance } = summarizeBalance(
		records,
		cashFlows,
		range,
		clock,
	);
	return { stats: { ...stats, ...countIn(records, range) }, ...balance };
}

/**
 * The curve starts from the balance carried into the window, so a deposit
 * raises the balance without counting as a profit.
 */
export function summarizeBalance(
	records: TradeRecord[],
	cashFlows: CashFlow[] = [],
	range: DateRange = UNBOUNDED,
	clock: DayClock = UTC_DAY,
): {
	stats: BalanceStats;
	equityCurve: EquityPoint[];
	firstDepositDay: string | null;
} {
	const flows = bucketCashFlows(cashFlows, range, clock);
	const realizations = records.flatMap(cashRealizations);
	const carriedPnl = sum(
		realizations
			.filter((item) => isBefore(item.at, range.from))
			.map((item) => finite(item.amount)),
	);
	const cashInRange = realizations.filter(
		(item) => !isBefore(item.at, range.from) && !isAfter(item.at, range.to),
	);

	const tradePnlByDay: DailyAmounts = new Map();
	for (const item of cashInRange) {
		addToDay(tradePnlByDay, tradingDay(item.at, clock), finite(item.amount));
	}

	const openingBalance = flows.carried + carriedPnl;
	const equityCurve = buildEquityCurve(
		openingBalance,
		tradePnlByDay,
		flows.adjustmentsByDay,
		flows.depositsByDay,
	);
	const activeTrades = records.filter(
		(trade) =>
			trade.status === TradeStatus.Open && !isAfter(trade.entryDate, range.to),
	).length;

	return {
		stats: {
			openingBalance: roundCents(openingBalance),
			netDeposits: roundCents(flows.netDeposits),
			totalBalance: equityCurve.at(-1)?.balance ?? roundCents(openingBalance),
			totalPnL: roundCents(
				sum(cashInRange.map((item) => finite(item.amount))) + flows.adjustments,
			),
			activeTrades,
		},
		equityCurve,
		firstDepositDay: firstDepositDay(cashFlows, clock),
	};
}

/**
 * Under a trade attribute filter, the trade metrics read only the matching
 * trades and leave out broker adjustments, which have no trade attributes.
 * The balance metrics and the equity curve stay account-wide. The performance
 * of the result curve belongs to the trades that `totalPnL` counts.
 */
export function summarizeScope(
	history: { trades: OutcomeRecord[]; cashFlows: CashFlow[] },
	matching: OutcomeRecord[] | undefined,
	range: DateRange = UNBOUNDED,
	clock: DayClock = UTC_DAY,
) {
	const account = summarizeTrades(
		history.trades,
		history.cashFlows,
		range,
		clock,
	);
	if (!matching)
		return {
			...account,
			resultCurve: account.equityCurve,
			scope: { isFiltered: false, excludedAdjustments: 0 },
		};

	const { stats, equityCurve: resultCurve } = summarizeTrades(
		matching,
		[],
		range,
		clock,
	);
	const { openingBalance, netDeposits, totalBalance } = account.stats;
	const excludedAdjustments = history.cashFlows.filter(
		(flow) =>
			flow.kind === AccountEntryKind.Adjustment &&
			!isBefore(flow.occurredAt, range.from) &&
			!isAfter(flow.occurredAt, range.to),
	).length;
	return {
		stats: { ...stats, openingBalance, netDeposits, totalBalance },
		equityCurve: account.equityCurve,
		firstDepositDay: account.firstDepositDay,
		resultCurve,
		scope: { isFiltered: true, excludedAdjustments },
	};
}
