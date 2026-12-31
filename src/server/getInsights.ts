import { createServerFn } from "@tanstack/react-start";
import { loadTradeChecks } from "@/db/account-history";
import { resolveAccounts } from "@/db/account-scope";
import { loadClosedAccounts } from "@/db/closed-scope";
import { loadPerformanceInsights } from "@/db/performance";
import { isAccountGroup } from "@/lib/account-scope";
import { analysisScopeSchema } from "@/lib/analysis-scope";
import { realizedAt } from "@/lib/analytics";
import {
	countWithMistake,
	habitGroups,
	habitsOf,
	orderRows,
} from "@/lib/habits";
import {
	DAY_ORDER_GROUPS,
	dayOrderGroups,
	type HabitGroup,
	medianRisk,
	SEQUENCE_GROUPS,
	sequenceGroups,
	WAIT_WINDOWS,
	waitGroups,
} from "@/lib/insights";
import { tradingDay } from "@/lib/trading-day";
import { authMiddleware } from "./auth-middleware";

export const getPerformanceInsights = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(analysisScopeSchema)
	.handler(({ data, context }) =>
		loadPerformanceInsights(context.userId, data),
	);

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
			return orderRows(closed, order, (trade) =>
				groupOf.get(trade.portfolioId)?.(trade.id),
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
