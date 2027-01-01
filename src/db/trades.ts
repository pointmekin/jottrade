import { and, eq, getTableColumns, sql, sum } from "drizzle-orm";
import { db } from "@/db";
import { resolveAccounts } from "@/db/account-scope";
import { loadBalanceAtEntry } from "@/db/balance-at-entry";
import { loadLosingAdd } from "@/db/losing-adds";
import { loadGroupLegs } from "@/db/position-groups";
import { readFloatingResults } from "@/db/position-prices";
import { loadPosition } from "@/db/positions";
import { waitsForReview } from "@/db/review-queue";
import { strategies, tradeExecutions, trades } from "@/db/schema";
import { listOf, ownedTrade, tradeOrder } from "@/db/trade-filter";
import { loadListDays, loadListTotals } from "@/db/trade-list";
import { tradeOutcome } from "@/db/trade-outcome-sql";
import { loadTagsByTrade, withTags } from "@/db/trade-tags";
import { type AccountScope, isAccountGroup } from "@/lib/account-scope";
import type { TradeFilter } from "@/lib/analysis-scope";
import { ExecutionKind, replayPosition } from "@/lib/position";
import { computeAccountReturn } from "@/lib/risk-metrics";
import { TradeStatus } from "@/lib/trade";
import { TRADE_PAGE_SIZE, tradeDay } from "@/lib/trade-list";
import { isDaySort, type TradeSort } from "@/lib/trade-sort";
import { clockOf } from "@/lib/trading-day";

/** One page of the trades that match a filter, with the totals of the whole list. */
export async function loadTrades(
	userId: string,
	data: TradeFilter & TradeSort & { page: number },
) {
	const accounts = await resolveAccounts(userId, data);
	const order = tradeOrder(data, accounts);
	// Find the ids first, so the database reads the wide rows and the exits of one page only.
	const page = db
		.select({ id: trades.id })
		.from(trades)
		.where(listOf(userId, accounts))
		.orderBy(...order)
		.limit(TRADE_PAGE_SIZE)
		.offset((data.page - 1) * TRADE_PAGE_SIZE)
		.as("page");
	const closedQuantity = db
		.select({ sum: sum(tradeExecutions.quantity) })
		.from(tradeExecutions)
		.where(
			and(
				eq(tradeExecutions.tradeId, trades.id),
				eq(tradeExecutions.userId, userId),
				eq(tradeExecutions.kind, ExecutionKind.Exit),
			),
		);

	const [rows, totals] = await Promise.all([
		db
			.select({
				...getTableColumns(trades),
				closedQuantity: sql<string | null>`(${closedQuantity})`,
				outcome: tradeOutcome,
				strategyName: strategies.name,
				isReviewed: sql<boolean>`not ${waitsForReview}`,
			})
			.from(page)
			.innerJoin(trades, eq(trades.id, page.id))
			.leftJoin(
				strategies,
				and(eq(strategies.id, trades.setupId), eq(strategies.userId, userId)),
			)
			.orderBy(...order),
		loadListTotals(userId, accounts),
	]);
	const clocks = new Map(
		accounts.map((account) => [account.portfolioId, clockOf(account)]),
	);
	const pageDays = isDaySort(data)
		? rows.map((row) =>
				tradeDay(row, clocks.get(row.portfolioId) ?? clockOf(data)),
			)
		: [];
	const [tagged, listDays, floating] = await Promise.all([
		withTags(userId, rows),
		loadListDays(userId, data.portfolioId, accounts, [...new Set(pageDays)]),
		readFloatingResults(
			userId,
			rows
				.filter((row) => row.status === TradeStatus.Open && row.brokerSource)
				.map((row) => row.id),
		),
	]);

	return {
		trades: tagged.map((trade) => ({
			...trade,
			floatingResult: floating.get(trade.id) ?? null,
		})),
		...totals,
		days: listDays,
		page: data.page,
		pageSize: TRADE_PAGE_SIZE,
	};
}

/** With one account, only a trade of that account. With several, the trade of any account of the user, because a link can name one that is left out. */
export async function loadTrade(
	userId: string,
	{ portfolioId, id }: { portfolioId: AccountScope; id: number },
) {
	const [[trade], tagsByTrade, balanceAtEntry] = await Promise.all([
		db
			.select()
			.from(trades)
			.where(
				and(
					ownedTrade(userId, id),
					isAccountGroup(portfolioId)
						? undefined
						: eq(trades.portfolioId, portfolioId),
				),
			),
		loadTagsByTrade(userId, [id]),
		loadBalanceAtEntry(userId, id),
	]);
	if (!trade) return null;

	return {
		...trade,
		losingAdd: await loadLosingAdd(userId, trade),
		tags: tagsByTrade.get(trade.id) ?? [],
		accountReturn: computeAccountReturn(
			{ ...trade, netPnl: Number(trade.netPnl ?? 0) },
			balanceAtEntry,
		),
	};
}

/** The fills of one trade, and the position after each of them. */
export async function loadTradeFills(userId: string, tradeId: number) {
	const { trade, instrument, fills } = await loadPosition(userId, tradeId);
	const legIds = [
		...new Set(fills.flatMap((fill) => fill.sourceTradeId ?? [])),
	];
	return {
		editRevision: trade.editRevision,
		isMaterialized: trade.executionCount > 0,
		legs: await loadGroupLegs(userId, legIds),
		fills,
		replay: replayPosition(trade.side, fills, instrument),
	};
}
