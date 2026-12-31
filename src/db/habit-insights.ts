import { loadTradeChecks } from "@/db/account-history";
import { resolveAccounts } from "@/db/account-scope";
import { loadClosedAccounts } from "@/db/closed-scope";
import { loadLosingAdds } from "@/db/losing-adds";
import { isAccountGroup } from "@/lib/account-scope";
import type { AnalysisScope } from "@/lib/analysis-scope";
import { realizedAt } from "@/lib/analytics";
import {
	countWithMistake,
	habitGroups,
	habitsOf,
	losingAddRows,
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

/** The habits of the period, and the results by the order of the trades. */
export async function loadHabitInsights(userId: string, scope: AnalysisScope) {
	const resolved = await resolveAccounts(userId, scope);
	const [{ accounts, closed, currency }, checks, adds] = await Promise.all([
		loadClosedAccounts(userId, scope.portfolioId, resolved),
		loadTradeChecks(userId, resolved),
		loadLosingAdds(
			userId,
			resolved.map(({ portfolioId }) => portfolioId),
		),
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
			accounts.map((account) => [account.scope.portfolioId, groupsIn(account)]),
		);
		return orderRows(closed, order, (trade) =>
			groupOf.get(trade.portfolioId)?.(trade.id),
		);
	};

	return {
		closedTrades: closed.length,
		withMistake: countWithMistake(trades),
		// The usual risk of a large and a small account together fits neither of them.
		usualRisk: isAccountGroup(scope.portfolioId)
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
		dayOrder: groupsOf(DAY_ORDER_GROUPS, ({ history, scope: account }) =>
			dayOrderGroups(history.trades, account),
		),
		waits: groupsOf(
			WAIT_WINDOWS.map(({ group }) => group),
			({ history }) => waitGroups(history.trades),
		),
		losingAdds: losingAddRows(closed, adds),
	};
}
