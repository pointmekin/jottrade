import { createServerFn } from "@tanstack/react-start";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { resolveAccounts } from "@/db/account-scope";
import { trades } from "@/db/schema";
import { listOf, tradeOrder } from "@/db/trade-filter";
import { countLists } from "@/db/trade-list";
import { loadTrade, loadTrades } from "@/db/trades";
import { accountScopeSchema } from "@/lib/account-scope";
import { tradeFilterSchema } from "@/lib/analysis-scope";
import { TRADE_COUNTS_LIMIT, TRADE_PAGE_SIZE } from "@/lib/trade-list";
import { sortedTradeFilterSchema } from "@/lib/trade-sort";
import { BULK_EDIT_LIMIT } from "@/lib/trade-tag";
import { authMiddleware } from "./auth-middleware";

const filterSchema = sortedTradeFilterSchema.extend({
	page: z.number().default(1),
});

export const getTrades = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(filterSchema)
	.handler(({ data, context }) => loadTrades(context.userId, data));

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

export const getTradeById = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(
		z.object({
			portfolioId: accountScopeSchema,
			id: z.coerce.number().int().positive(),
		}),
	)
	.handler(({ data, context }) => loadTrade(context.userId, data));
