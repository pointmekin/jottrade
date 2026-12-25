import { eq } from "drizzle-orm";
import { db } from "@/db";
import {
	type AccountHistory,
	loadAccounts,
	loadMatchingTrades,
} from "@/db/account-history";
import { resolveAccounts } from "@/db/account-scope";
import { loadPortfolioCurrency } from "@/db/portfolios";
import { strategies } from "@/db/schema";
import { type AccountScope, isAccountGroup } from "@/lib/account-scope";
import {
	type AccountAnalysisScope,
	type AnalysisScope,
	toDateRange,
} from "@/lib/analysis-scope";
import { closedTradesInRange } from "@/lib/analytics";
import { groupBy } from "@/lib/group-by";
import { calculateRealizedR } from "@/lib/trade-risk";
import { clockOf } from "@/lib/trading-day";

type AccountTrade = AccountHistory["trades"][number];

const closedWithR = (
	trades: AccountTrade[],
	scope: AccountAnalysisScope,
	currency: string,
) => {
	const clock = clockOf(scope);
	return closedTradesInRange(trades, toDateRange(scope)).map((trade) => ({
		...trade,
		// Without `Required`, a column that the history does not read would only make each R null.
		r: calculateRealizedR(
			{ ...trade, netPnl: String(trade.netPnl) } satisfies Required<
				Parameters<typeof calculateRealizedR>[0]
			>,
			currency,
		),
		clock,
	}));
};

export type ClosedTrade = ReturnType<typeof closedWithR>[number];

/** The one currency of a scope. A group has no account in another currency. */
export const loadScopeCurrency = async (
	userId: string,
	portfolioId: AccountScope,
) =>
	isAccountGroup(portfolioId)
		? portfolioId.currency
		: loadPortfolioCurrency(userId, portfolioId);

/** The closed trades that every Insights page counts, each with its realized R, and each account with the whole history behind them. */
export const loadClosedScope = async (userId: string, scope: AnalysisScope) =>
	loadClosedAccounts(
		userId,
		scope.portfolioId,
		await resolveAccounts(userId, scope),
	);

/** The same for accounts that `resolveAccounts` already made from the scope. */
export async function loadClosedAccounts(
	userId: string,
	portfolioId: AccountScope,
	resolved: AccountAnalysisScope[],
) {
	const [loaded, currency] = await Promise.all([
		loadAccounts(userId, resolved),
		loadScopeCurrency(userId, portfolioId),
	]);
	const accounts = loaded.map((account) => ({
		...account,
		closed: closedWithR(
			account.matching ?? account.history.trades,
			account.scope,
			currency,
		),
	}));
	return {
		accounts,
		closed: accounts.flatMap(({ closed }) => closed),
		currency,
	};
}

/** The part of the closed scope that uses one strategy. Under a filter for another strategy, that is nothing. */
export async function loadClosedStrategyScope(
	userId: string,
	scope: AnalysisScope,
	strategyId: number,
) {
	if (scope.setupId !== undefined && scope.setupId !== strategyId) return [];
	const accounts = await resolveAccounts(userId, {
		...scope,
		setupId: strategyId,
	});
	const [matching = [], currency] = await Promise.all([
		loadMatchingTrades(userId, accounts),
		loadScopeCurrency(userId, scope.portfolioId),
	]);
	const byAccount = groupBy(matching, (trade) => trade.portfolioId);
	return accounts.flatMap((account) =>
		closedWithR(byAccount.get(account.portfolioId) ?? [], account, currency),
	);
}

export async function loadStrategyNames(userId: string) {
	const rows = await db
		.select({ id: strategies.id, name: strategies.name })
		.from(strategies)
		.where(eq(strategies.userId, userId));
	return new Map(rows.map(({ id, name }) => [String(id), name]));
}
