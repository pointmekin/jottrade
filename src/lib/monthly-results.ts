import { AccountEntryKind } from "./account-entry";
import {
	type CashFlow,
	cashRealizations,
	finite,
	firstDepositDay,
	realizedAt,
	type TradeRecord,
} from "./analytics";
import { roundCents } from "./currency";
import { TradeStatus } from "./trade";
import { type DayClock, tradingDay } from "./trading-day";

/** Why a month has a result and no percent. */
export const NoPercentReason = {
	/** A balance without a deposit holds only results, so a percent of it says nothing. */
	NoDeposit: "no-deposit",
	StartedInMonth: "started-in-month",
	NoBalance: "no-balance",
	/** A closed trade of the month, or an earlier one, has no result. */
	NoResult: "no-result",
} as const;
export type NoPercentReason =
	(typeof NoPercentReason)[keyof typeof NoPercentReason];

export type MonthResult = {
	/** `YYYY-MM`, in trading days. */
	month: string;
	/** The exits of the month, partial ones included. Null when no trade of the month has a known result. */
	amount: number | null;
	percent: number | null;
	noPercent: NoPercentReason | null;
	/** Null when it is not known. */
	startBalance: number | null;
	/** Deposits minus withdrawals in the month. They are not a result. */
	netDeposits: number;
	closedTrades: number;
	/** Closed trades without a result. They are not in the amount. */
	withoutResult: number;
	/** An exit of a position that is still open, or that also has an exit in another month. Trades counts it at the close only. */
	differsFromTrades: boolean;
};

type MonthTrade = TradeRecord & { hasResult: boolean };

export type MonthAccount = {
	history: { trades: MonthTrade[]; cashFlows: CashFlow[] };
	/** The trades that match the filters. Undefined without a filter. */
	matching: MonthTrade[] | undefined;
	clock: DayClock;
};

type Counted = Pick<
	MonthResult,
	"amount" | "closedTrades" | "withoutResult" | "differsFromTrades"
>;

const NOTHING: Counted = {
	amount: null,
	closedTrades: 0,
	withoutResult: 0,
	differsFromTrades: false,
};

const addCounted = (a: Counted, b: Counted): Counted => ({
	amount:
		a.amount === null && b.amount === null
			? null
			: (a.amount ?? 0) + (b.amount ?? 0),
	closedTrades: a.closedTrades + b.closedTrades,
	withoutResult: a.withoutResult + b.withoutResult,
	differsFromTrades: a.differsFromTrades || b.differsFromTrades,
});

const monthOf = (at: Date, clock: DayClock) =>
	tradingDay(at, clock).slice(0, 7);

/** A closed trade without a P&L and without fills. It counts as nothing, never as zero. */
const isWithoutResult = (trade: MonthTrade) =>
	trade.status === TradeStatus.Closed &&
	!trade.hasResult &&
	!trade.realizations;

function countByMonth(trades: MonthTrade[], clock: DayClock) {
	const months = new Map<string, Counted>();
	const add = (at: Date, part: Partial<Counted>) => {
		const month = monthOf(at, clock);
		const known = months.get(month) ?? NOTHING;
		months.set(month, addCounted(known, { ...NOTHING, ...part }));
	};
	for (const trade of trades) {
		const isClosed = trade.status === TradeStatus.Closed;
		const isUnknown = isWithoutResult(trade);
		if (isClosed)
			add(realizedAt(trade), {
				closedTrades: 1,
				withoutResult: isUnknown ? 1 : 0,
			});
		if (isUnknown) continue;
		const exits = cashRealizations(trade);
		const ownMonths = new Set(exits.map(({ at }) => monthOf(at, clock)));
		for (const { at, amount } of exits)
			add(at, {
				amount: finite(amount),
				differsFromTrades: !isClosed || ownMonths.size > 1,
			});
	}
	return months;
}

/** What one account has at the start of a month, and its deposits in the month. */
function accountBalances({ history, clock }: MonthAccount) {
	const changes = new Map<string, number>();
	const deposits = new Map<string, number>();
	const add = (sums: Map<string, number>, at: Date, amount: number) => {
		const month = monthOf(at, clock);
		sums.set(month, (sums.get(month) ?? 0) + finite(amount));
	};
	for (const { at, amount } of history.trades.flatMap(cashRealizations))
		add(changes, at, amount);
	for (const { occurredAt, amount, kind } of history.cashFlows) {
		add(changes, occurredAt, amount);
		if (kind !== AccountEntryKind.Adjustment) add(deposits, occurredAt, amount);
	}
	const firstDeposit = firstDepositDay(history.cashFlows, clock)?.slice(0, 7);
	const unknownMonths = history.trades
		.filter(isWithoutResult)
		.map((trade) => monthOf(realizedAt(trade), clock));
	return (month: string) => {
		const earlier = [...changes].filter(([key]) => key < month);
		return {
			isNew: earlier.length === 0,
			balance: earlier.reduce((sum, [, amount]) => sum + amount, 0),
			netDeposits: deposits.get(month) ?? 0,
			hasDeposit: firstDeposit !== undefined && firstDeposit < month,
			startsNow: firstDeposit === month,
			hasUnknownResult: unknownMonths.some((key) => key < month),
		};
	};
}

type Start = ReturnType<ReturnType<typeof accountBalances>>;

function noPercentReason({
	isNew,
	balance,
	hasDeposit,
	startsNow,
	hasUnknownResult,
	hasResult,
}: Start & { hasResult: boolean }) {
	// An account that has nothing yet adds nothing to the balance of the others.
	if (isNew && !hasResult) return null;
	if (!hasDeposit)
		return startsNow
			? NoPercentReason.StartedInMonth
			: NoPercentReason.NoDeposit;
	if (hasUnknownResult) return NoPercentReason.NoResult;
	return hasResult && roundCents(balance) <= 0
		? NoPercentReason.NoBalance
		: null;
}

/**
 * The result of each month with a closed trade or a partial exit, as Calendar
 * adds it up. The percent divides it by the balance of the whole account at the
 * start of the month. Several accounts are one sum, each with its own trading day.
 */
export function monthlyResults(accounts: MonthAccount[]): MonthResult[] {
	const parts = accounts.map((account) => ({
		counted: countByMonth(
			account.matching ?? account.history.trades,
			account.clock,
		),
		startOf: accountBalances(account),
	}));
	const months = [
		...new Set(parts.flatMap(({ counted }) => [...counted.keys()])),
	].sort((a, b) => a.localeCompare(b));
	return months.map((month) => {
		const total = parts.reduce(
			(sum, { counted }) => addCounted(sum, counted.get(month) ?? NOTHING),
			NOTHING,
		);
		const starts = parts.map(({ counted, startOf }) => ({
			...startOf(month),
			hasResult: counted.has(month),
		}));
		const amount = total.amount === null ? null : roundCents(total.amount);
		const balance = roundCents(
			starts.reduce((sum, start) => sum + start.balance, 0),
		);
		const reasons = starts.map(noPercentReason);
		const unknown = reasons.find((reason) => reason !== null) ?? null;
		const isBalanceKnown = starts.every(
			({ isNew, hasDeposit, hasUnknownResult }) =>
				isNew || (hasDeposit && !hasUnknownResult),
		);
		const noPercent =
			(total.withoutResult > 0 && NoPercentReason.NoResult) ||
			unknown ||
			(balance <= 0 ? NoPercentReason.NoBalance : null);
		return {
			...total,
			month,
			amount,
			noPercent,
			percent: noPercent || amount === null ? null : (amount / balance) * 100,
			startBalance: isBalanceKnown ? balance : null,
			netDeposits: roundCents(
				starts.reduce((sum, { netDeposits }) => sum + netDeposits, 0),
			),
		};
	});
}

export type YearResults = {
	year: string;
	/** January first. A month without a result is null. */
	months: (MonthResult | null)[];
	amount: number | null;
	percent: number | null;
};

/**
 * The percents of the months, one after the other: +10% and +10% are +21%. So a
 * deposit in the year does not change it. One month without a percent breaks it.
 */
function linkedPercent(months: MonthResult[]) {
	let growth = 1;
	for (const { percent } of months) {
		if (percent === null || percent <= -100) return null;
		growth *= 1 + percent / 100;
	}
	return (growth - 1) * 100;
}

/** One row for each year with a result, newest first. */
export function yearRows(results: MonthResult[]): YearResults[] {
	const years = [...new Set(results.map(({ month }) => month.slice(0, 4)))];
	return years.reverse().map((year) => {
		const own = results.filter(({ month }) => month.startsWith(year));
		const known = own.flatMap(({ amount }) =>
			amount === null ? [] : [amount],
		);
		return {
			year,
			months: Array.from({ length: 12 }, (_, index) => {
				const key = `${year}-${String(index + 1).padStart(2, "0")}`;
				return own.find(({ month }) => month === key) ?? null;
			}),
			amount: known.length
				? roundCents(known.reduce((sum, amount) => sum + amount, 0))
				: null,
			percent: linkedPercent(own),
		};
	});
}

export const lastDayOfMonth = (month: string) =>
	new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0))
		.toISOString()
		.slice(0, 10);
