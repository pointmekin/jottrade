import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { withRealizations } from "@/db/positions";
import { cashFlows, trades } from "@/db/schema";
import { positionRow } from "@/db/trade-filter";
import { summarizeBalance } from "@/lib/analytics";

function groupByAccount<T extends { portfolioId: number }>(rows: T[]) {
	const groups = new Map<number, T[]>();
	for (const row of rows) {
		const group = groups.get(row.portfolioId);
		if (group) group.push(row);
		else groups.set(row.portfolioId, [row]);
	}
	return groups;
}

/** The balance of each account that has activity, with the calculation that Home uses. */
export async function loadAccountBalances(userId: string) {
	const [tradeRows, flowRows] = await Promise.all([
		db
			.select({
				id: trades.id,
				portfolioId: trades.portfolioId,
				status: trades.status,
				entryDate: trades.entryDate,
				exitDate: trades.exitDate,
				netPnl: trades.netPnl,
				executionCount: trades.executionCount,
			})
			.from(trades)
			.where(and(positionRow, eq(trades.userId, userId))),
		db
			.select({
				portfolioId: cashFlows.portfolioId,
				occurredAt: cashFlows.occurredAt,
				amount: cashFlows.amount,
				kind: cashFlows.kind,
			})
			.from(cashFlows)
			.where(eq(cashFlows.userId, userId)),
	]);
	const tradesByAccount = groupByAccount(
		await withRealizations(
			userId,
			tradeRows.map((row) => ({ ...row, netPnl: Number(row.netPnl ?? 0) })),
		),
	);
	const flowsByAccount = groupByAccount(
		flowRows.map((row) => ({ ...row, amount: Number(row.amount) })),
	);
	const accountIds = new Set([
		...tradesByAccount.keys(),
		...flowsByAccount.keys(),
	]);
	return new Map(
		[...accountIds].map((id) => [
			id,
			summarizeBalance(
				tradesByAccount.get(id) ?? [],
				flowsByAccount.get(id) ?? [],
			).stats.totalBalance,
		]),
	);
}
