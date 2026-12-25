import { createServerFn } from "@tanstack/react-start";
import { and, eq, getTableColumns, sql, sum } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { loadAccountHistory } from "@/db/account-history";
import { resolveAccounts } from "@/db/account-scope";
import { readFloatingResults } from "@/db/position-prices";
import { strategies, tradeExecutions, trades } from "@/db/schema";
import { listOf, tradeOrder } from "@/db/trade-filter";
import { countLists, loadListDays, loadListTotals } from "@/db/trade-list";
import { loadTagsByTrade, withTags } from "@/db/trade-tags";
import { accountScopeSchema, isAccountGroup } from "@/lib/account-scope";
import { tradeFilterSchema } from "@/lib/analysis-scope";
import { ExecutionKind } from "@/lib/position";
import { computeAccountReturn } from "@/lib/risk-metrics";
import { TradeStatus } from "@/lib/trade";
import {
	TRADE_COUNTS_LIMIT,
	TRADE_PAGE_SIZE,
	tradeDay,
} from "@/lib/trade-list";
import { isDaySort, sortedTradeFilterSchema } from "@/lib/trade-sort";
import { BULK_EDIT_LIMIT } from "@/lib/trade-tag";
import { clockOf } from "@/lib/trading-day";
import { authMiddleware } from "./auth-middleware";

const filterSchema = sortedTradeFilterSchema.extend({
	page: z.number().default(1),
});

export const getTrades = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(filterSchema)
	.handler(async ({ data, context }) => {
		const { userId } = context;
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
					strategyName: strategies.name,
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
	});

/** How many trades each filter gives: the options of the filters, and the saved views. */
export const getTradeCounts = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(
		z.object({ filters: z.array(tradeFilterSchema).max(TRADE_COUNTS_LIMIT) }),
	)
	.handler(({ data, context }) => countLists(context.userId, data.filters));

/** Every trade id that matches the filter, for "select all matching"; capped one above the bulk limit so the client can tell when it is exceeded. */
export const getTradeIds = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(sortedTradeFilterSchema)
	.handler(async ({ data, context }) => {
		const { userId } = context;
		const accounts = await resolveAccounts(userId, data);
		const rows = await db
			.select({ id: trades.id })
			.from(trades)
			.where(listOf(userId, accounts))
			.orderBy(...tradeOrder(data, accounts))
			.limit(BULK_EDIT_LIMIT + 1);
		return rows.map((row) => row.id);
	});

/**
 * The trades before and after one trade in a filtered, sorted list, and its place in it.
 * Null when the trade is not in that list. The database reads the list; the answer is one row.
 */
export const getTradeNeighbours = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(
		sortedTradeFilterSchema.extend({ id: z.number().int().positive() }),
	)
	.handler(async ({ data, context }) => {
		const accounts = await resolveAccounts(context.userId, data);
		const comma = sql`, `;
		const order = sql`(order by ${sql.join(tradeOrder(data, accounts), comma)})`;
		const list = db
			.select({
				id: trades.id,
				previousId: sql<number | null>`lag(${trades.id}) over ${order}`.as(
					"previous_id",
				),
				nextId: sql<number | null>`lead(${trades.id}) over ${order}`.as(
					"next_id",
				),
				position: sql<string>`row_number() over ${order}`.as("position"),
				total: sql<string>`count(*) over ()`.as("total"),
			})
			.from(trades)
			.where(listOf(context.userId, accounts))
			.as("list");
		const [row] = await db.select().from(list).where(eq(list.id, data.id));
		if (!row) return null;
		const position = Number(row.position);
		return {
			previousId: row.previousId,
			nextId: row.nextId,
			position,
			total: Number(row.total),
			page: Math.ceil(position / TRADE_PAGE_SIZE),
		};
	});

/** With one account, only a trade of that account. With several, the trade of any account of the user, because a link can name one that is left out. */
export const getTradeById = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(
		z.object({
			portfolioId: accountScopeSchema,
			id: z.coerce.number().int().positive(),
		}),
	)
	.handler(async ({ data, context }) => {
		const { userId } = context;
		const { portfolioId } = data;
		const isGroup = isAccountGroup(portfolioId);
		const [[trade], known] = await Promise.all([
			db
				.select()
				.from(trades)
				.where(
					and(
						eq(trades.id, data.id),
						isGroup ? undefined : eq(trades.portfolioId, portfolioId),
						eq(trades.userId, userId),
					),
				),
			isGroup ? undefined : loadAccountHistory(userId, portfolioId),
		]);
		if (!trade) return null;
		const [history, tagsByTrade] = await Promise.all([
			known ?? loadAccountHistory(userId, trade.portfolioId),
			loadTagsByTrade(userId, [trade.id]),
		]);

		return {
			...trade,
			tags: tagsByTrade.get(trade.id) ?? [],
			accountReturn: computeAccountReturn(
				{ ...trade, netPnl: Number(trade.netPnl ?? 0) },
				history.trades,
				history.cashFlows,
			),
		};
	});
