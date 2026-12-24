import { eq } from "drizzle-orm";
import { db } from "@/db";
import { loadAccountHistory, loadMatchingTrades } from "@/db/account-history";
import { loadPortfolioCurrency } from "@/db/portfolios";
import { strategies } from "@/db/schema";
import { type AnalysisScope, toDateRange } from "@/lib/analysis-scope";
import { closedTradesInRange } from "@/lib/analytics";
import { calculateRealizedR } from "@/lib/trade-risk";

type AccountTrade = Awaited<
	ReturnType<typeof loadAccountHistory>
>["trades"][number];

const closedWithR = (
	trades: AccountTrade[],
	scope: AnalysisScope,
	currency: string,
) =>
	closedTradesInRange(trades, toDateRange(scope)).map((trade) => ({
		...trade,
		r: calculateRealizedR({ ...trade, netPnl: String(trade.netPnl) }, currency),
	}));

export type ClosedTrade = ReturnType<typeof closedWithR>[number];

/** The closed trades that every Insights page counts, each with its realized R, and the whole account history behind them. */
export async function loadClosedScope(userId: string, scope: AnalysisScope) {
	const [history, matching, currency] = await Promise.all([
		loadAccountHistory(userId, scope.portfolioId),
		loadMatchingTrades(userId, scope),
		loadPortfolioCurrency(userId, scope.portfolioId),
	]);
	const closed = closedWithR(matching ?? history.trades, scope, currency);
	return { history, closed, currency };
}

/** The part of the closed scope that uses one strategy. Under a filter for another strategy, that is nothing. */
export async function loadClosedStrategyScope(
	userId: string,
	scope: AnalysisScope,
	strategyId: number,
) {
	if (scope.setupId !== undefined && scope.setupId !== strategyId) return [];
	const [matching, currency] = await Promise.all([
		loadMatchingTrades(userId, { ...scope, setupId: strategyId }),
		loadPortfolioCurrency(userId, scope.portfolioId),
	]);
	return closedWithR(matching ?? [], scope, currency);
}

export async function loadStrategyNames(userId: string) {
	const rows = await db
		.select({ id: strategies.id, name: strategies.name })
		.from(strategies)
		.where(eq(strategies.userId, userId));
	return new Map(rows.map(({ id, name }) => [String(id), name]));
}
