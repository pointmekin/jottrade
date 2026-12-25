import { createServerFn } from "@tanstack/react-start";
import { loadTradeChecks, withNotes } from "@/db/account-history";
import { resolveAccounts } from "@/db/account-scope";
import {
	type ClosedTrade,
	loadClosedAccounts,
	loadClosedScope,
	loadStrategyNames,
} from "@/db/closed-scope";
import { isAccountGroup } from "@/lib/account-scope";
import { analysisScopeSchema } from "@/lib/analysis-scope";
import { realizedAt } from "@/lib/analytics";
import { hourLabel, WEEKDAY_NAMES, zonedHour } from "@/lib/date";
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
import { tradingDay, tradingWeekday } from "@/lib/trading-day";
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
		const [best, worst] = await Promise.all([
			withNotes(context.userId, bestTrades(closed, EXTREMES)),
			withNotes(context.userId, worstTrades(closed, EXTREMES)),
		]);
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
				winners: computeAvgHoldTime(closed.filter((t) => t.netPnl > 0)),
				losers: computeAvgHoldTime(closed.filter((t) => t.netPnl < 0)),
			},
			best: best.map(toListedTrade),
			worst: worst.map(toListedTrade),
		};
	});

export type PerformanceInsights = Awaited<
	ReturnType<typeof getPerformanceInsights>
>;

export const getHabitInsights = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(analysisScopeSchema)
	.handler(async ({ data, context }) => {
		const { userId } = context;
		const resolved = await resolveAccounts(userId, data);
		const [{ accounts, closed, currency }, checks] = await Promise.all([
			loadClosedAccounts(userId, data.portfolioId, resolved),
			loadTradeChecks(userId, resolved),
		]);
		const usesStrategies = closed.some((trade) => trade.setupId !== null);
		const trades = closed.map((trade) => ({
			...trade,
			habits: habitsOf(trade, {
				ruleCheck: checks.ruleCheck,
				usesStrategies,
			}),
		}));
		/** The trades before a trade are those of its own account. */
		const groupsOf = (
			order: HabitGroup[],
			groupsIn: (
				account: (typeof accounts)[number],
			) => (id: number) => HabitGroup | undefined,
		) => {
			const groupOf = new Map(
				accounts.map((account) => [
					account.scope.portfolioId,
					groupsIn(account),
				]),
			);
			return orderedGroups(
				closed,
				order,
				(trade) => groupOf.get(trade.portfolioId)?.(trade.id),
				(key) => HABIT_GROUP_LABEL[key],
			);
		};

		return {
			closedTrades: closed.length,
			withMistake: countWithMistake(trades),
			// The usual risk of a large and a small account together fits neither of them.
			usualRisk: isAccountGroup(data.portfolioId)
				? null
				: medianRisk(closed, currency),
			habits: habitGroups(trades),
			trades: trades.map((trade) => ({
				day: tradingDay(realizedAt(trade), trade.clock),
				netPnl: trade.netPnl,
				habits: trade.habits,
			})),
			sequence: groupsOf(SEQUENCE_GROUPS, ({ history }) =>
				sequenceGroups(history.trades),
			),
			dayOrder: groupsOf(DAY_ORDER_GROUPS, ({ history, scope }) =>
				dayOrderGroups(history.trades, scope),
			),
			waits: groupsOf(
				WAIT_WINDOWS.map(({ group }) => group),
				({ history }) => waitGroups(history.trades),
			),
		};
	});

export type HabitInsights = Awaited<ReturnType<typeof getHabitInsights>>;
