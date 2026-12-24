import { createServerFn } from "@tanstack/react-start";
import { and, count, eq, getTableColumns, sql, sum } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { loadAccountHistory } from "@/db/account-history";
import { tradeExecutions, trades } from "@/db/schema";
import { tradeConditions, tradeOrder } from "@/db/trade-filter";
import { loadTagsByTrade, withTags } from "@/db/trade-tags";
import { ExecutionKind } from "@/lib/position";
import { computeAccountReturn } from "@/lib/risk-metrics";
import { TradeStatus } from "@/lib/trade";
import { sortedTradeFilterSchema } from "@/lib/trade-sort";
import { BULK_EDIT_LIMIT } from "@/lib/trade-tag";
import { authMiddleware } from "./auth-middleware";

const PAGE_SIZE = 50;

const filterSchema = sortedTradeFilterSchema.extend({
	page: z.number().default(1),
});

export const getTrades = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(filterSchema)
	.handler(async ({ data, context }) => {
		const { userId } = context;
		const where = tradeConditions(userId, data);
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

		const [rows, [{ total }], [closed]] = await Promise.all([
			db
				.select({
					...getTableColumns(trades),
					closedQuantity: exits.closedQuantity,
				})
				.from(trades)
				.leftJoin(exits, eq(exits.tradeId, trades.id))
				.where(where)
				.orderBy(...tradeOrder(data))
				.limit(PAGE_SIZE)
				.offset((data.page - 1) * PAGE_SIZE),
			db.select({ total: count() }).from(trades).where(where),
			db
				.select({ count: count(), netPnl: sum(trades.netPnl) })
				.from(trades)
				.where(and(where, eq(trades.status, TradeStatus.Closed))),
		]);

		return {
			trades: await withTags(userId, rows),
			total: Number(total),
			closedSummary: {
				count: Number(closed.count),
				netPnl: Number(closed.netPnl ?? 0),
			},
			page: data.page,
			pageSize: PAGE_SIZE,
		};
	});

/** Every trade id that matches the filter, for "select all matching"; capped one above the bulk limit so the client can tell when it is exceeded. */
export const getTradeIds = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(sortedTradeFilterSchema)
	.handler(async ({ data, context }) => {
		const { userId } = context;
		const rows = await db
			.select({ id: trades.id })
			.from(trades)
			.where(tradeConditions(userId, data))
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
			.where(tradeConditions(context.userId, data))
			.as("list");
		const [row] = await db.select().from(list).where(eq(list.id, data.id));
		if (!row) return null;
		const position = Number(row.position);
		return {
			previousId: row.previousId,
			nextId: row.nextId,
			position,
			total: Number(row.total),
			page: Math.ceil(position / PAGE_SIZE),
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
