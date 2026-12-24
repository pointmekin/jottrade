import { and, asc, eq, sum } from "drizzle-orm";
import { db } from "@/db";
import { requireOwnedPortfolio } from "@/db/portfolios";
import { tradeExecutions, trades } from "@/db/schema";
import { positionRow } from "@/db/trade-filter";
import { DEFAULT_CURRENCY } from "@/lib/currency";
import { toOpenRisk } from "@/lib/open-risk";
import { ExecutionKind } from "@/lib/position";
import { TradeStatus } from "@/lib/trade";

export async function loadOpenRisk(userId: string, portfolioId: number) {
	const account = await requireOwnedPortfolio(userId, portfolioId);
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
	const rows = await db
		.select({
			id: trades.id,
			symbol: trades.symbol,
			side: trades.side,
			entryDate: trades.entryDate,
			entryPrice: trades.entryPrice,
			quantity: trades.quantity,
			closedQuantity: exits.closedQuantity,
			initialStopPrice: trades.initialStopPrice,
			managementStopPrice: trades.managementStopPrice,
			initialRiskSnapshot: trades.initialRiskSnapshot,
		})
		.from(trades)
		.leftJoin(exits, eq(exits.tradeId, trades.id))
		.where(
			and(
				positionRow,
				eq(trades.userId, userId),
				eq(trades.portfolioId, portfolioId),
				eq(trades.status, TradeStatus.Open),
			),
		)
		.orderBy(asc(trades.entryDate));
	return rows.map((row) =>
		toOpenRisk(row, account.currency ?? DEFAULT_CURRENCY),
	);
}
