import { createServerFn } from "@tanstack/react-start";
import { loadTradeChecks } from "@/db/account-history";
import {
	type ClosedTrade,
	loadClosedScope,
	loadStrategyNames,
} from "@/db/closed-scope";
import { analysisScopeSchema } from "@/lib/analysis-scope";
import { realizedAt } from "@/lib/analytics";
import {
	hourLabel,
	toDayKey,
	WEEKDAY_NAMES,
	zonedDayOfWeek,
	zonedHour,
} from "@/lib/date";
import { countWithMistake, habitGroups, habitsOf } from "@/lib/habits";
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
import {
	DAY_ORDER_GROUPS,
	dayOrderGroups,
	HABIT_GROUP_LABEL,
	type HabitGroup,
	medianRisk,
	SEQUENCE_GROUPS,
	SESSION_WINDOWS,
	sequenceGroups,
	sessionName,
	sessionOf,
	WAIT_WINDOWS,
	waitGroups,
} from "@/lib/insights";
import { NO_STRATEGY } from "@/lib/journal-search";
import { computeAvgHoldTime } from "@/lib/risk-metrics";
import { TRADE_SIDE_LABEL, type TradeSide } from "@/lib/trade";
import { authMiddleware } from "./auth-middleware";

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

export const getPerformanceInsights = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(analysisScopeSchema)
	.handler(async ({ data, context }) => {
		const [{ closed }, strategyNames] = await Promise.all([
			loadClosedScope(context.userId, data),
			loadStrategyNames(context.userId),
		]);
		const { timeZone } = data;

		return {
			closedTrades: closed.length,
			withR: closed.filter((trade) => trade.r !== null).length,
			byStrategy: insightGroups(
				closed,
				(trade) =>
					trade.setupId === null ? NO_STRATEGY : String(trade.setupId),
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
				(trade) => String(zonedDayOfWeek(realizedAt(trade), timeZone)),
				(key) => WEEKDAY_NAMES[Number(key)],
			),
			bySide: insightGroups(
				closed,
				(trade) => trade.side,
				(key) => TRADE_SIDE_LABEL[key as TradeSide],
			).sort(byResult),
			byEntryHour: insightGroups(
				closed,
				(trade) => String(zonedHour(trade.entryDate, timeZone)),
				(key) => hourLabel(Number(key)),
			).sort((a, b) => Number(a.key) - Number(b.key)),
			cells: sessionWeekdayCells(closed, timeZone),
			spread: spreadOfR(closed),
			streaks: longestStreaks(closed),
			held: {
				winners: computeAvgHoldTime(closed.filter((t) => t.netPnl > 0)),
				losers: computeAvgHoldTime(closed.filter((t) => t.netPnl < 0)),
			},
			best: bestTrades(closed, EXTREMES).map(toListedTrade),
			worst: worstTrades(closed, EXTREMES).map(toListedTrade),
		};
	});

export type PerformanceInsights = Awaited<
	ReturnType<typeof getPerformanceInsights>
>;

export const getHabitInsights = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(analysisScopeSchema)
	.handler(async ({ data, context }) => {
		const [{ history, closed, currency }, checks] = await Promise.all([
			loadClosedScope(context.userId, data),
			loadTradeChecks(context.userId, data.portfolioId),
		]);
		const { timeZone } = data;
		const usesStrategies = closed.some((trade) => trade.setupId !== null);
		const trades = closed.map((trade) => ({
			...trade,
			habits: habitsOf(trade, {
				ruleCheck: checks.ruleCheck,
				usesStrategies,
			}),
		}));
		const groupsOf = (
			order: HabitGroup[],
			groupOf: (id: number) => HabitGroup | undefined,
		) =>
			orderedGroups(
				closed,
				order,
				(trade) => groupOf(trade.id),
				(key) => HABIT_GROUP_LABEL[key],
			);

		return {
			closedTrades: closed.length,
			withMistake: countWithMistake(trades),
			usualRisk: medianRisk(closed, currency),
			habits: habitGroups(trades),
			trades: trades.map((trade) => ({
				day: toDayKey(realizedAt(trade), timeZone),
				netPnl: trade.netPnl,
				habits: trade.habits,
			})),
			sequence: groupsOf(SEQUENCE_GROUPS, sequenceGroups(history.trades)),
			dayOrder: groupsOf(
				DAY_ORDER_GROUPS,
				dayOrderGroups(history.trades, timeZone),
			),
			waits: groupsOf(
				WAIT_WINDOWS.map(({ group }) => group),
				waitGroups(history.trades),
			),
		};
	});

export type HabitInsights = Awaited<ReturnType<typeof getHabitInsights>>;
