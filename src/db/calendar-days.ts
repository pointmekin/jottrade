import { and, eq, exists, gte, inArray, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { withRealizations } from "@/db/positions";
import { tradeExecutions, trades } from "@/db/schema";
import {
	positionRow,
	scopeDateBound,
	tradeConditions,
	tradeScopeDate,
} from "@/db/trade-filter";
import { zonedWeekday } from "@/db/trading-day-sql";
import type { AnalysisScope } from "@/lib/analysis-scope";
import { groupTradesByDay } from "@/lib/calendar-days";
import { ExecutionKind } from "@/lib/position";
import type { DayClock } from "@/lib/trading-day";

/**
 * The calendar days of a half-open range. The calendar and the period strip share it.
 * Only the calendar shows notes, so the strip does not read them.
 */
export async function loadCalendarDays(
	userId: string,
	scope: AnalysisScope,
	range: { from: Date; to: Date },
	{ withNotes = false } = {},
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
			notes: withNotes ? trades.notes : sql<string | null>`null`,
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
	return groupTradesByDay(withExits, range, scope);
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

const WEEKEND = [0, 6];

/** True when a trade or an exit of the account counts on a Saturday or a Sunday, in any month. */
export async function hasWeekendTrade(
	userId: string,
	portfolioId: number,
	clock: DayClock,
) {
	const isOnWeekend = (column: typeof tradeScopeDate) =>
		inArray(zonedWeekday(column, clock), WEEKEND);
	const weekendExit = db
		.select({ id: tradeExecutions.id })
		.from(tradeExecutions)
		.where(
			and(
				eq(tradeExecutions.tradeId, trades.id),
				eq(tradeExecutions.kind, ExecutionKind.Exit),
				isOnWeekend(sql`${tradeExecutions.executedAt}`),
			),
		);
	const rows = await db
		.select({ id: trades.id })
		.from(trades)
		.where(
			and(
				positionRow,
				eq(trades.userId, userId),
				eq(trades.portfolioId, portfolioId),
				or(isOnWeekend(tradeScopeDate), exists(weekendExit)),
			),
		)
		.limit(1);
	return rows.length > 0;
}

/** The ids of the trades that match the filters, on any day. */
export async function filteredTradeIds(userId: string, scope: AnalysisScope) {
	const rows = await db
		.select({ id: trades.id })
		.from(trades)
		.where(
			tradeConditions(userId, {
				...scope,
				dateFrom: undefined,
				dateTo: undefined,
			}),
		);
	return new Set(rows.map((row) => row.id));
}
