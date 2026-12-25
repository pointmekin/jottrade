import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { withRealizations } from "@/db/positions";
import { cashFlows, trades } from "@/db/schema";
import {
	inAnyAccount,
	positionRow,
	tradeAdherence,
	tradeConditions,
	tradeRuleCheck,
} from "@/db/trade-filter";
import {
	type AccountFilter,
	isTradeAttributeFiltered,
} from "@/lib/analysis-scope";
import { groupBy } from "@/lib/group-by";

const toTradeRecord = (trade: typeof trades.$inferSelect) => ({
	...trade,
	netPnl: Number(trade.netPnl ?? 0),
});

/** Every trade and cash flow of some accounts, by account. An account of another user has none. */
export async function loadAccountHistories(
	userId: string,
	portfolioIds: number[],
) {
	const [tradeRows, flowRows] = portfolioIds.length
		? await Promise.all([
				db
					.select()
					.from(trades)
					.where(
						and(
							positionRow,
							eq(trades.userId, userId),
							inArray(trades.portfolioId, portfolioIds),
						),
					),
				db
					.select({
						portfolioId: cashFlows.portfolioId,
						occurredAt: cashFlows.occurredAt,
						amount: cashFlows.amount,
						kind: cashFlows.kind,
					})
					.from(cashFlows)
					.where(
						and(
							eq(cashFlows.userId, userId),
							inArray(cashFlows.portfolioId, portfolioIds),
						),
					),
			])
		: [[], []];
	const byAccount = groupBy(
		await withRealizations(userId, tradeRows.map(toTradeRecord)),
		(trade) => trade.portfolioId,
	);
	const flowsByAccount = groupBy(flowRows, (flow) => flow.portfolioId);
	return new Map(
		portfolioIds.map((id) => [
			id,
			{
				trades: byAccount.get(id) ?? [],
				cashFlows: (flowsByAccount.get(id) ?? []).map(
					({ occurredAt, amount, kind }) => ({
						occurredAt,
						amount: Number(amount),
						kind,
					}),
				),
			},
		]),
	);
}

export async function loadAccountHistory(userId: string, portfolioId: number) {
	const histories = await loadAccountHistories(userId, [portfolioId]);
	return histories.get(portfolioId) ?? { trades: [], cashFlows: [] };
}

export type AccountHistory = Awaited<ReturnType<typeof loadAccountHistory>>;

/**
 * The trades that match the trade attributes, or `undefined` without a trade
 * attribute filter. The caller applies the period, so open positions carried
 * into it still count.
 */
export async function loadMatchingTrades(
	userId: string,
	accounts: AccountFilter[],
) {
	const [filter] = accounts;
	if (!filter || !isTradeAttributeFiltered(filter)) return undefined;
	const rows = await db
		.select()
		.from(trades)
		.where(
			inAnyAccount(accounts, (account) =>
				tradeConditions(userId, {
					...account,
					dateFrom: undefined,
					dateTo: undefined,
				}),
			),
		);
	return withRealizations(userId, rows.map(toTradeRecord));
}

/** Each account with its own history, and the part of it that matches the filters. */
export async function loadAccounts<T extends AccountFilter>(
	userId: string,
	accounts: T[],
) {
	const [histories, matching] = await Promise.all([
		loadAccountHistories(
			userId,
			accounts.map(({ portfolioId }) => portfolioId),
		),
		loadMatchingTrades(userId, accounts),
	]);
	const matchingOf =
		matching && groupBy(matching, (trade) => trade.portfolioId);
	return accounts.map((scope) => ({
		scope,
		history: histories.get(scope.portfolioId) ?? { trades: [], cashFlows: [] },
		matching: matchingOf && (matchingOf.get(scope.portfolioId) ?? []),
	}));
}

export async function loadTradeChecks(
	userId: string,
	accounts: { portfolioId: number }[],
) {
	const rows = accounts.length
		? await db
				.select({
					id: trades.id,
					adherence: tradeAdherence,
					ruleCheck: tradeRuleCheck,
				})
				.from(trades)
				.where(
					and(
						positionRow,
						eq(trades.userId, userId),
						inArray(
							trades.portfolioId,
							accounts.map(({ portfolioId }) => portfolioId),
						),
					),
				)
		: [];
	return {
		adherence: new Map(rows.map((row) => [row.id, row.adherence])),
		ruleCheck: new Map(rows.map((row) => [row.id, row.ruleCheck])),
	};
}
