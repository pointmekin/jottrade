import { and, eq, exists, gte, lt, or } from "drizzle-orm";
import { db } from "@/db";
import { withRealizations } from "@/db/positions";
import { tradeExecutions, trades } from "@/db/schema";
import {
	positionRow,
	scopeDateBound,
	tradeConditions,
	tradeScopeDate,
} from "@/db/trade-filter";
import type { AnalysisScope } from "@/lib/analysis-scope";
import { groupTradesByDay } from "@/lib/calendar-days";
import { ExecutionKind } from "@/lib/position";

/** The calendar days of a half-open range. The calendar and the period strip share it. */
export async function loadCalendarDays(
	userId: string,
	scope: AnalysisScope,
	range: { from: Date; to: Date },
) {
	const from = scopeDateBound(range.from.toISOString());
	const to = scopeDateBound(range.to.toISOString());
	const exitInRange = db
		.select({ id: tradeExecutions.id })
		.from(tradeExecutions)
		.where(
			and(
				eq(tradeExecutions.tradeId, trades.id),
				eq(tradeExecutions.kind, ExecutionKind.Exit),
				gte(tradeExecutions.executedAt, from),
				lt(tradeExecutions.executedAt, to),
			),
		);
	const rows = await db
		.select({
			id: trades.id,
			symbol: trades.symbol,
			side: trades.side,
			status: trades.status,
			netPnl: trades.netPnl,
			entryDate: trades.entryDate,
			exitDate: trades.exitDate,
			executionCount: trades.executionCount,
		})
		.from(trades)
		.where(
			and(
				tradeConditions(userId, {
					...scope,
					dateFrom: undefined,
					dateTo: undefined,
				}),
				or(
					and(gte(tradeScopeDate, from), lt(tradeScopeDate, to)),
					exists(exitInRange),
				),
			),
		);
	const withExits = await withRealizations(
		userId,
		rows.map((row) => ({
			...row,
			netPnl: row.netPnl === null ? null : Number(row.netPnl),
		})),
	);
	return groupTradesByDay(withExits, range, scope.timeZone);
}

export async function hasAnyTrade(userId: string, portfolioId: number) {
	const rows = await db
		.select({ id: trades.id })
		.from(trades)
		.where(
			and(
				positionRow,
				eq(trades.userId, userId),
				eq(trades.portfolioId, portfolioId),
			),
		)
		.limit(1);
	return rows.length > 0;
}
