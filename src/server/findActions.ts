import { createServerFn } from "@tanstack/react-start";
import {
	and,
	count,
	desc,
	eq,
	ilike,
	ne,
	or,
	type SQL,
	sql,
} from "drizzle-orm";
import { db } from "@/db";
import { readOpenPosition } from "@/db/position-prices";
import { portfolios, strategies, trades } from "@/db/schema";
import {
	containsPattern,
	tradeConditions,
	tradeScopeDate,
} from "@/db/trade-filter";
import {
	FIND_ROW_LIMIT,
	FIND_SYMBOL_LIMIT,
	type FoundTrades,
	findContext,
	findTradesSchema,
	findWords,
	symbolTexts,
} from "@/lib/find-trades";
import { TradeStatus } from "@/lib/trade";
import { calculateRealizedR } from "@/lib/trade-risk";
import { authMiddleware } from "./auth-middleware";

const isOpen = eq(trades.status, TradeStatus.Open);
/** Also true for a trade with no status. */
const isNotOpen = sql`${trades.status} is distinct from ${TradeStatus.Open}`;

const symbolHas = (text: string) =>
	or(
		...symbolTexts(text).map((part) =>
			ilike(trades.symbol, containsPattern(part)),
		),
	);

function matchRows(
	userId: string,
	portfolioId: number,
	matches: SQL | undefined,
) {
	return db
		.select({
			id: trades.id,
			symbol: trades.symbol,
			side: trades.side,
			status: trades.status,
			entryDate: trades.entryDate,
			exitDate: trades.exitDate,
			netPnl: trades.netPnl,
			initialRiskAmount: trades.initialRiskAmount,
			initialRiskSnapshot: trades.initialRiskSnapshot,
			brokerSource: trades.brokerSource,
			notes: trades.notes,
			strategy: strategies.name,
			currency: portfolios.currency,
		})
		.from(trades)
		.innerJoin(portfolios, eq(portfolios.id, trades.portfolioId))
		.leftJoin(
			strategies,
			and(eq(strategies.id, trades.setupId), eq(strategies.userId, userId)),
		)
		.where(and(tradeConditions(userId, { portfolioId }), matches))
		.orderBy(desc(tradeScopeDate), desc(trades.id))
		.limit(FIND_ROW_LIMIT + 1);
}

/** Trades on one account where each word is in the symbol, the strategy or the note. */
export const findTrades = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(findTradesSchema)
	.handler(async ({ data, context }): Promise<FoundTrades> => {
		const { userId } = context;
		const { portfolioId } = data;
		const words = findWords(data.text);
		const matches = and(
			...words.map((word) =>
				or(
					symbolHas(word),
					ilike(strategies.name, containsPattern(word)),
					ilike(trades.notes, containsPattern(word)),
				),
			),
		);
		const total = count();
		const [open, others, symbols] = await Promise.all([
			matchRows(userId, portfolioId, and(matches, isOpen)),
			matchRows(userId, portfolioId, and(matches, isNotOpen)),
			db
				.select({ symbol: trades.symbol, count: total })
				.from(trades)
				.where(
					and(tradeConditions(userId, { portfolioId }), symbolHas(data.text)),
				)
				.groupBy(trades.symbol)
				.orderBy(
					ne(sql`lower(${trades.symbol})`, data.text.toLowerCase()),
					desc(total),
					trades.symbol,
				)
				.limit(FIND_SYMBOL_LIMIT),
		]);
		const rows = [
			...open.slice(0, FIND_ROW_LIMIT),
			...others.slice(0, FIND_ROW_LIMIT),
		];
		const prices = await Promise.all(
			rows.map((row) =>
				row.status === TradeStatus.Open && row.brokerSource
					? readOpenPosition(userId, portfolioId, row.id)
					: null,
			),
		);
		return {
			trades: rows.map((row, index) => {
				const price = prices[index];
				return {
					id: row.id,
					symbol: row.symbol,
					side: row.side,
					status: row.status,
					entryDate: row.entryDate,
					exitDate: row.exitDate,
					netPnl: row.netPnl,
					realizedR: calculateRealizedR(row, row.currency ?? undefined),
					context: findContext(row.notes, row.strategy, words),
					open: price && {
						price: price.price,
						floatingResult: price.floatingResult,
					},
				};
			}),
			symbols: symbols.map((row) => ({ ...row, count: Number(row.count) })),
			hasMore: open.length > FIND_ROW_LIMIT || others.length > FIND_ROW_LIMIT,
		};
	});
