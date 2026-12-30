import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import {
	cashFlows,
	importFormats,
	portfolios,
	reviewPeriods,
	reviewSourceCashFlows,
	reviewSourceTrades,
	riskRuleVersions,
	savedSymbols,
	savedViews,
	strategies,
	tags,
	tradeExecutions,
	trades,
	tradeTags,
} from "@/db/schema";
import { liveTrade } from "@/db/trade-filter";

function withoutUserId<Row extends { userId: string }>(
	row: Row,
): Omit<Row, "userId"> {
	const copy: Partial<Row> = { ...row };
	delete copy.userId;
	return copy as Omit<Row, "userId">;
}

/**
 * Reads only rows the user owns; credentials and sessions live in other tables and are never read.
 * A trade in the bin is left out, with its fills and its tags.
 */
export async function loadArchiveTables(userId: string) {
	const [
		accountRows,
		tradeRows,
		cashFlowRows,
		strategyRows,
		reviewRows,
		sourceTradeRows,
		sourceCashFlowRows,
		tagRows,
		tradeTagRows,
		savedViewRows,
		savedSymbolRows,
		importFormatRows,
		riskRuleVersionRows,
		tradeExecutionRows,
	] = await Promise.all([
		db.select().from(portfolios).where(eq(portfolios.userId, userId)),
		db
			.select()
			.from(trades)
			.where(and(liveTrade, eq(trades.userId, userId)))
			// PostgreSQL can move a row after an update, so a restore would change the order.
			.orderBy(trades.id),
		db.select().from(cashFlows).where(eq(cashFlows.userId, userId)),
		db.select().from(strategies).where(eq(strategies.userId, userId)),
		db.select().from(reviewPeriods).where(eq(reviewPeriods.userId, userId)),
		db
			.select({ link: reviewSourceTrades })
			.from(reviewSourceTrades)
			.innerJoin(
				reviewPeriods,
				eq(reviewSourceTrades.reviewId, reviewPeriods.id),
			)
			.where(eq(reviewPeriods.userId, userId)),
		db
			.select({ link: reviewSourceCashFlows })
			.from(reviewSourceCashFlows)
			.innerJoin(
				reviewPeriods,
				eq(reviewSourceCashFlows.reviewId, reviewPeriods.id),
			)
			.where(eq(reviewPeriods.userId, userId)),
		db.select().from(tags).where(eq(tags.userId, userId)),
		db
			.select({ link: tradeTags })
			.from(tradeTags)
			.innerJoin(tags, eq(tradeTags.tagId, tags.id))
			.innerJoin(trades, and(liveTrade, eq(tradeTags.tradeId, trades.id)))
			.where(eq(tags.userId, userId))
			.orderBy(tradeTags.tradeId, tradeTags.tagId),
		db.select().from(savedViews).where(eq(savedViews.userId, userId)),
		db.select().from(savedSymbols).where(eq(savedSymbols.userId, userId)),
		db.select().from(importFormats).where(eq(importFormats.userId, userId)),
		db
			.select()
			.from(riskRuleVersions)
			.where(eq(riskRuleVersions.userId, userId)),
		db
			.select({ fill: tradeExecutions })
			.from(tradeExecutions)
			.innerJoin(trades, and(liveTrade, eq(tradeExecutions.tradeId, trades.id)))
			.where(eq(tradeExecutions.userId, userId))
			.orderBy(tradeExecutions.id),
	]);
	return {
		accounts: accountRows.map(withoutUserId),
		trades: tradeRows.map(({ clientDraftId: _, deletedAt: __, ...trade }) =>
			withoutUserId(trade),
		),
		cashFlows: cashFlowRows.map(withoutUserId),
		strategies: strategyRows.map(withoutUserId),
		reviews: reviewRows.map(withoutUserId),
		reviewSourceTrades: sourceTradeRows.map((row) => row.link),
		reviewSourceCashFlows: sourceCashFlowRows.map((row) => row.link),
		tags: tagRows.map(withoutUserId),
		tradeTags: tradeTagRows.map((row) => row.link),
		savedViews: savedViewRows.map(withoutUserId),
		savedSymbols: savedSymbolRows.map(withoutUserId),
		importFormats: importFormatRows.map(withoutUserId),
		riskRuleVersions: riskRuleVersionRows.map(withoutUserId),
		tradeExecutions: tradeExecutionRows.map((row) => withoutUserId(row.fill)),
	};
}
