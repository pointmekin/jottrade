import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { cashFlows, tradeExecutions, trades } from "@/db/schema";
import { positionRow } from "@/db/trade-filter";
import { ExecutionKind } from "@/lib/position";
import { TradeStatus } from "@/lib/trade";

/**
 * The balance of the account of a trade just before its entry, as one number.
 *
 * It must equal the `totalBalance` of `summarizeTrades` for the time before the
 * entry. `balance-at-entry.integration.test.ts` compares the two.
 */
export async function loadBalanceAtEntry(userId: string, tradeId: number) {
	const isClosed = eq(trades.status, TradeStatus.Closed);
	// The last exit of a closed position takes the rounding rest, so its exits add up to its net P&L.
	const exitsBeforeEntry = sql`
		SELECT CASE
			WHEN ${isClosed} AND max(${tradeExecutions.executedAt}) < entry.at THEN ${trades.netPnl}
			ELSE sum(${tradeExecutions.realizedPnl}) FILTER (WHERE ${tradeExecutions.executedAt} < entry.at)
		END
		FROM ${tradeExecutions}
		WHERE ${tradeExecutions.tradeId} = ${trades.id}
			AND ${tradeExecutions.userId} = ${userId}
			AND ${tradeExecutions.kind} = ${ExecutionKind.Exit}`;
	// An imported result can have more than two decimals. SQL rounds the exact sum; a float can lose half a cent.
	// JavaScript dates have no microseconds, so the entry loses them here too.
	const result = await db.execute<{ balance: string }>(sql`
		WITH entry AS (
			SELECT ${trades.portfolioId} AS account_id, date_trunc('milliseconds', ${trades.entryDate}) AS at
			FROM ${trades}
			WHERE ${trades.id} = ${tradeId} AND ${trades.userId} = ${userId}
		)
		SELECT round(coalesce(sum(amount), 0), 2) AS balance FROM (
			SELECT CASE
				WHEN ${trades.executionCount} > 0 THEN (${exitsBeforeEntry})
				WHEN ${isClosed} AND coalesce(${trades.exitDate}, ${trades.entryDate}) < entry.at THEN ${trades.netPnl}
			END AS amount
			FROM entry
			JOIN ${trades} ON ${trades.portfolioId} = entry.account_id
			WHERE ${trades.userId} = ${userId} AND ${positionRow}
			UNION ALL
			SELECT ${cashFlows.amount}
			FROM entry
			JOIN ${cashFlows} ON ${cashFlows.portfolioId} = entry.account_id
			WHERE ${cashFlows.userId} = ${userId} AND ${cashFlows.occurredAt} < entry.at
		) AS amounts`);
	return Number(result.rows[0].balance);
}
