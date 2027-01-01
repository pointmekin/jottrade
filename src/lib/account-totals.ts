import {
	type CashFlow,
	closedTradesInRange,
	countResults,
	type DateRange,
	type EquityPoint,
	finite,
	type OutcomeRecord,
	summarizeScope,
} from "./analytics";
import { roundCents } from "./currency";
import type { DayClock } from "./trading-day";

export type AccountPart = {
	history: { trades: OutcomeRecord[]; cashFlows: CashFlow[] };
	/** The trades that match the filters. Undefined without a filter. */
	matching: OutcomeRecord[] | undefined;
	range: DateRange;
	clock: DayClock;
};

type ScopeSummary = ReturnType<typeof summarizeScope>;
type Curve = { opening: number; points: EquityPoint[] };

/** The values of one account on each day. Before its first point, it has its opening balance and no result. */
function valuesOn({ opening, points }: Curve, days: string[]) {
	let next = 0;
	let value = { balance: points[0]?.balance ?? opening, performance: 0 };
	return days.map((day) => {
		while (next < points.length && points[next].date <= day) {
			value = points[next];
			next += 1;
		}
		return value;
	});
}

/** One line for several accounts: on each day, the sum of what every account has at the end of its own day. */
export function mergeCurves(curves: Curve[]): EquityPoint[] {
	const days = [
		...new Set(curves.flatMap(({ points }) => points.map(({ date }) => date))),
	].sort((a, b) => a.localeCompare(b));
	const values = curves.map((curve) => valuesOn(curve, days));
	return days.map((date, index) => {
		const total = (key: "balance" | "performance") =>
			roundCents(values.reduce((sum, own) => sum + own[index][key], 0));
		return {
			date,
			balance: total("balance"),
			performance: total("performance"),
		};
	});
}

const ADDED = [
	"openingBalance",
	"netDeposits",
	"totalBalance",
	"totalPnL",
	"activeTrades",
] as const;

/**
 * The summary of one account, or of several accounts of one currency. Money and
 * counts are the sums of the accounts. Win rate and profit factor come from all
 * trades together, because rates do not add up.
 */
export function summarizeAccounts(accounts: AccountPart[]): ScopeSummary {
	const parts = accounts.map(({ history, matching, range, clock }) =>
		summarizeScope(history, matching, range, clock),
	);
	if (parts.length === 1) return parts[0];

	const closed = accounts.flatMap(({ history, matching, range }) =>
		closedTradesInRange(matching ?? history.trades, range).map(
			({ netPnl, outcome }) => ({ netPnl: finite(netPnl), outcome }),
		),
	);
	const added = Object.fromEntries(
		ADDED.map((key) => [
			key,
			roundCents(parts.reduce((sum, { stats }) => sum + stats[key], 0)),
		]),
	) as Pick<ScopeSummary["stats"], (typeof ADDED)[number]>;
	const lineOf = (key: "equityCurve" | "resultCurve") =>
		mergeCurves(
			parts.map((part) => ({
				opening: part.stats.openingBalance,
				points: part[key],
			})),
		);
	return {
		stats: { ...countResults(closed), ...added },
		equityCurve: lineOf("equityCurve"),
		// Only the drawdown percent reads it, and several accounts have none.
		firstDepositDay: null,
		resultCurve: lineOf("resultCurve"),
		scope: {
			isFiltered: parts.some(({ scope }) => scope.isFiltered),
			excludedAdjustments: parts.reduce(
				(sum, { scope }) => sum + scope.excludedAdjustments,
				0,
			),
		},
	};
}
