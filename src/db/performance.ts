import { loadAccounts, withNotes } from "@/db/account-history";
import { resolveAccounts } from "@/db/account-scope";
import {
	type ClosedTrade,
	loadClosedScope,
	loadStrategyNames,
} from "@/db/closed-scope";
import { loadWeekStart } from "@/db/review-preferences";
import { loadSessions } from "@/db/trading-sessions";
import { AccountEntryKind } from "@/lib/account-entry";
import { summarizeAccounts } from "@/lib/account-totals";
import { type AnalysisScope, toDateRange } from "@/lib/analysis-scope";
import { realizedAt } from "@/lib/analytics";
import { hourLabel, WEEKDAY_NAMES, zonedHour } from "@/lib/date";
import { FigureStep, figurePoints } from "@/lib/figure-over-time";
import { groupBy } from "@/lib/group-by";
import { splitByOutcome } from "@/lib/group-summary";
import {
	bestTrades,
	byResult,
	insightGroups,
	longestStreaks,
	sessionWeekdayCells,
	spreadOfR,
	summarizeInsight,
	toListedTrade,
	worstTrades,
} from "@/lib/insight-groups";
import { NO_STRATEGY } from "@/lib/journal-search";
import { monthlyResults } from "@/lib/monthly-results";
import { computeAvgHoldTime } from "@/lib/risk-metrics";
import { TRADE_SIDE_LABEL, type TradeSide } from "@/lib/trade";
import { clockOf, tradingWeekday } from "@/lib/trading-day";
import { OTHER_SESSION, sessionGroups, sessionOf } from "@/lib/trading-session";

const EXTREMES = 5;
const MONDAY_FIRST = ["1", "2", "3", "4", "5", "6", "0"];

/** Groups with a fixed order, without the ones that have no trade. */
function orderedGroups<K extends string>(
	closed: ClosedTrade[],
	order: K[],
	keyOf: (trade: ClosedTrade) => K | undefined,
	nameOf: (key: K) => string,
) {
	const groups = groupBy(closed, keyOf);
	return order.flatMap((key) => {
		const trades = groups.get(key);
		return trades ? [summarizeInsight(key, nameOf(key), trades)] : [];
	});
}

/** The totals and the balance line of the period. */
export async function loadAnalytics(userId: string, scope: AnalysisScope) {
	// The whole history loads because the window needs the balance carried into it.
	const accounts = await loadAccounts(
		userId,
		await resolveAccounts(userId, scope),
	);
	return summarizeAccounts(
		accounts.map(({ scope: account, history, matching }) => ({
			history,
			matching,
			range: toDateRange(account),
			clock: clockOf(account),
		})),
	);
}

/** The closed trades of the period in groups: strategy, symbol, session, weekday, side and entry hour. */
export async function loadPerformanceInsights(
	userId: string,
	scope: AnalysisScope,
) {
	const [{ accounts, closed }, strategyNames, sessions] = await Promise.all([
		loadClosedScope(userId, scope),
		loadStrategyNames(userId),
		loadSessions(userId),
	]);
	const sessionNames = new Map(
		sessionGroups(sessions).map(({ key, name }) => [key, name]),
	);
	// Each read of a clock is slow, and two groupings need the session.
	const sessionById = new Map(
		closed.map(({ id, entryDate }) => [id, sessionOf(sessions, entryDate)]),
	);
	const sessionFor = ({ id }: ClosedTrade) =>
		sessionById.get(id) ?? OTHER_SESSION.key;
	const [weekStartsOn, best, worst] = await Promise.all([
		loadWeekStart(
			userId,
			accounts.map(({ scope }) => scope.portfolioId),
		),
		withNotes(userId, bestTrades(closed, EXTREMES)),
		withNotes(userId, worstTrades(closed, EXTREMES)),
	]);
	const { wins: won, losses: lost } = splitByOutcome(closed);
	return {
		closedTrades: closed.length,
		withR: closed.filter((trade) => trade.r !== null).length,
		byStrategy: insightGroups(
			closed,
			(trade) => (trade.setupId === null ? NO_STRATEGY : String(trade.setupId)),
			(key) =>
				key === NO_STRATEGY
					? "No strategy"
					: (strategyNames.get(key) ?? "Unknown"),
		).sort(byResult),
		bySymbol: insightGroups(
			closed,
			(trade) => trade.symbol,
			(key) => key,
		).sort(byResult),
		bySession: orderedGroups(
			closed,
			[...sessionNames.keys()],
			sessionFor,
			(key) => sessionNames.get(key) ?? key,
		),
		byWeekday: orderedGroups(
			closed,
			MONDAY_FIRST,
			(trade) => String(tradingWeekday(realizedAt(trade), trade.clock)),
			(key) => WEEKDAY_NAMES[Number(key)],
		),
		bySide: insightGroups(
			closed,
			(trade) => trade.side,
			(key) => TRADE_SIDE_LABEL[key as TradeSide],
		).sort(byResult),
		byEntryHour: insightGroups(
			closed,
			(trade) => String(zonedHour(trade.entryDate, trade.clock.timeZone)),
			(key) => hourLabel(Number(key)),
		).sort((a, b) => Number(a.key) - Number(b.key)),
		cells: sessionWeekdayCells(closed, sessionFor),
		sessions,
		spread: spreadOfR(closed),
		streaks: longestStreaks(closed),
		held: {
			winners: computeAvgHoldTime(won),
			losers: computeAvgHoldTime(lost),
		},
		best: best.map(toListedTrade),
		worst: worst.map(toListedTrade),
		/** Whole months of the whole history: the period does not cut them. */
		months: monthlyResults(
			accounts.map((account) => ({
				history: account.history,
				matching: account.matching,
				clock: clockOf(account.scope),
			})),
		),
		/** The months leave them out, as Calendar does. */
		hasAdjustments: accounts.some(({ history }) =>
			history.cashFlows.some(
				({ kind }) => kind === AccountEntryKind.Adjustment,
			),
		),
		overTime: {
			[FigureStep.Week]: figurePoints(closed, FigureStep.Week, weekStartsOn),
			[FigureStep.Month]: figurePoints(closed, FigureStep.Month, weekStartsOn),
		},
	};
}
