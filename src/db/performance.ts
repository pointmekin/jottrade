import { loadAccounts, withNotes } from "@/db/account-history";
import { resolveAccounts } from "@/db/account-scope";
import {
	type ClosedTrade,
	loadClosedScope,
	loadStrategyNames,
} from "@/db/closed-scope";
import { summarizeAccounts } from "@/lib/account-totals";
import { type AnalysisScope, toDateRange } from "@/lib/analysis-scope";
import { realizedAt } from "@/lib/analytics";
import { hourLabel, WEEKDAY_NAMES, zonedHour } from "@/lib/date";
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
import { SESSION_WINDOWS, sessionName, sessionOf } from "@/lib/insights";
import { NO_STRATEGY } from "@/lib/journal-search";
import { computeAvgHoldTime } from "@/lib/risk-metrics";
import { TRADE_SIDE_LABEL, type TradeSide } from "@/lib/trade";
import { clockOf, tradingWeekday } from "@/lib/trading-day";

const EXTREMES = 5;
const MONDAY_FIRST = ["1", "2", "3", "4", "5", "6", "0"];

/** Groups with a fixed order, without the ones that have no trade. */
function orderedGroups<K extends string>(
	closed: ClosedTrade[],
	order: K[],
	keyOf: (trade: ClosedTrade) => K | undefined,
	nameOf: (key: K) => string,
) {
	return order.flatMap((key) => {
		const trades = closed.filter((trade) => keyOf(trade) === key);
		return trades.length ? [summarizeInsight(key, nameOf(key), trades)] : [];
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
	const [{ closed }, strategyNames] = await Promise.all([
		loadClosedScope(userId, scope),
		loadStrategyNames(userId),
	]);
	const [best, worst] = await Promise.all([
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
			SESSION_WINDOWS.map(({ session }) => session),
			(trade) => sessionOf(trade.entryDate),
			sessionName,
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
		cells: sessionWeekdayCells(closed),
		spread: spreadOfR(closed),
		streaks: longestStreaks(closed),
		held: {
			winners: computeAvgHoldTime(won),
			losers: computeAvgHoldTime(lost),
		},
		best: best.map(toListedTrade),
		worst: worst.map(toListedTrade),
	};
}
