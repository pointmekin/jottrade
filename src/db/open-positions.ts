import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { loadOpenRisk } from "@/db/open-risk";
import { readOpenPrices } from "@/db/position-prices";
import { trades } from "@/db/schema";
import { positionRow } from "@/db/trade-filter";
import { TradeStatus } from "@/lib/trade";

/** Every open trade of the account, in the order of the "Open" group in Trades. No period and no filter hides one. */
export async function loadOpenPositions(userId: string, portfolioId: number) {
	const [risks, prices, rows] = await Promise.all([
		loadOpenRisk(userId, portfolioId),
		readOpenPrices(userId, portfolioId),
		db
			.select({
				id: trades.id,
				portfolioId: trades.portfolioId,
				side: trades.side,
				status: trades.status,
				entryPrice: trades.entryPrice,
				exitPrice: trades.exitPrice,
				targetPrice: trades.targetPrice,
				initialTargetPrice: trades.initialTargetPrice,
				initialStopPrice: trades.initialStopPrice,
				managementStopPrice: trades.managementStopPrice,
				executionCount: trades.executionCount,
			})
			.from(trades)
			.where(
				and(
					positionRow,
					eq(trades.userId, userId),
					eq(trades.portfolioId, portfolioId),
					eq(trades.status, TradeStatus.Open),
				),
			)
			.orderBy(desc(trades.entryDate), desc(trades.id)),
	]);
	const riskOf = new Map(risks.map((risk) => [risk.id, risk]));
	// A trade that closes between the reads is in one of them only.
	return rows.flatMap((row) => {
		const risk = riskOf.get(row.id);
		const price = prices.get(row.id);
		return risk && price ? [{ ...row, ...risk, ...price }] : [];
	});
}

export type OpenPosition = Awaited<
	ReturnType<typeof loadOpenPositions>
>[number];
