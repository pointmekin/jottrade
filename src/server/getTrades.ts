import { createServerFn } from "@tanstack/react-start";
import { and, eq, getTableColumns, sql, sum } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { loadAccountHistory } from "@/db/account-history";
import { readFloatingResults } from "@/db/position-prices";
import { strategies, tradeExecutions, trades } from "@/db/schema";
import { listConditions, tradeOrder } from "@/db/trade-filter";
import {
	countLists,
	loadListDays,
	loadListTotals,
	withReviews,
} from "@/db/trade-list";
import { loadTagsByTrade, withTags } from "@/db/trade-tags";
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
		const where = listConditions(userId, data);
		const exits = db
			.select({
				tradeId: tradeExecutions.tradeId,
				closedQuantity: sum(tradeExecutions.quantity).as("closed_quantity"),
			})
			.from(tradeExecutions)
			.where(
				and(
					eq(tradeExecutions.userId, userId),
					eq(tradeExecutions.kind, ExecutionKind.Exit),
				),
			)
			.groupBy(tradeExecutions.tradeId)
			.as("exits");

		const [rows, totals, days] = await Promise.all([
			db
				.select({
					...getTableColumns(trades),
					closedQuantity: exits.closedQuantity,
					strategyName: strategies.name,
				})
				.from(trades)
				.leftJoin(exits, eq(exits.tradeId, trades.id))
				.leftJoin(
					strategies,
					and(eq(strategies.id, trades.setupId), eq(strategies.userId, userId)),
				)
				.where(where)
				.orderBy(...tradeOrder(data))
				.limit(TRADE_PAGE_SIZE)
				.offset((data.page - 1) * TRADE_PAGE_SIZE),
			loadListTotals(userId, data),
			isDaySort(data) ? loadListDays(userId, data) : [],
		]);
		const clock = clockOf(data);
		const pageDays = new Set(rows.map((row) => tradeDay(row, clock)));
		const [tagged, listDays, floating] = await Promise.all([
			withTags(userId, rows),
			withReviews(
				userId,
				data.portfolioId,
				days.filter(({ day }) => pageDays.has(day)),
			),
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
		const rows = await db
			.select({ id: trades.id })
			.from(trades)
			.where(listConditions(userId, data))
			.orderBy(...tradeOrder(data))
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
		const comma = sql`, `;
		const order = sql`(order by ${sql.join(tradeOrder(data), comma)})`;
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
			.where(listConditions(context.userId, data))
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

export const getTradeById = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(
		z.object({
			portfolioId: z.number().int().positive(),
			id: z.coerce.number().int().positive(),
		}),
	)
	.handler(async ({ data, context }) => {
		const { userId } = context;
		const [history, [trade]] = await Promise.all([
			loadAccountHistory(userId, data.portfolioId),
			db
				.select()
				.from(trades)
				.where(
					and(
						eq(trades.id, data.id),
						eq(trades.portfolioId, data.portfolioId),
						eq(trades.userId, userId),
					),
				),
		]);
		if (!trade) return null;
		const tagsByTrade = await loadTagsByTrade(userId, [trade.id]);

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
