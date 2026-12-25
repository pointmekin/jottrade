import {
	and,
	count,
	eq,
	inArray,
	lt,
	not,
	type SQL,
	sql,
	sum,
} from "drizzle-orm";
import { db } from "@/db";
import { resolveEach } from "@/db/account-scope";
import { reviewPeriods, tradeExecutions, trades } from "@/db/schema";
import {
	inAnyAccount,
	isUnclosed,
	listOf,
	scopeDateBound,
	tradeScopeDate,
} from "@/db/trade-filter";
import { accountDay } from "@/db/trading-day-sql";
import { type AccountScope, isAccountGroup } from "@/lib/account-scope";
import type { AccountFilter, TradeFilter } from "@/lib/analysis-scope";
import { ExecutionKind } from "@/lib/position";
import { ReviewKind, ReviewStatus } from "@/lib/review";
import { TradeStatus } from "@/lib/trade";
import type { ListDay } from "@/lib/trade-list";

const countWhere = (condition: SQL | undefined) =>
	sql<number>`count(*) filter (where ${condition})`.mapWith(Number);

/** Counts and the closed result of the whole list, not of one page. */
export async function loadListTotals(
	userId: string,
	accounts: AccountFilter[],
) {
	const isClosed = eq(trades.status, TradeStatus.Closed);
	const isBefore = inAnyAccount(accounts, ({ portfolioId, dateFrom }) =>
		dateFrom
			? and(
					eq(trades.portfolioId, portfolioId),
					sql`${tradeScopeDate} < ${scopeDateBound(dateFrom)}`,
				)
			: sql`false`,
	);
	const countOf = (status: TradeStatus) =>
		countWhere(eq(trades.status, status));
	const earlierOf = (status: TradeStatus) =>
		countWhere(and(eq(trades.status, status), isBefore));
	const [row] = await db
		.select({
			total: count(),
			closed: countWhere(isClosed),
			netPnl: sql<
				string | null
			>`sum(${trades.netPnl}) filter (where ${isClosed})`,
			open: countOf(TradeStatus.Open),
			openEarlier: earlierOf(TradeStatus.Open),
			pending: countOf(TradeStatus.Pending),
			pendingEarlier: earlierOf(TradeStatus.Pending),
		})
		.from(trades)
		.where(listOf(userId, accounts));
	return {
		total: row.total,
		closedSummary: { count: row.closed, netPnl: Number(row.netPnl ?? 0) },
		open: { count: row.open, earlier: row.openEarlier },
		pending: { count: row.pending, earlier: row.pendingEarlier },
	};
}

/** The part of a position that closed on a day before its last exit. Calendar counts it on that day. */
const earlierExits = (accounts: AccountFilter[]) =>
	db
		.select({ sum: sum(tradeExecutions.realizedPnl) })
		.from(tradeExecutions)
		.where(
			and(
				eq(tradeExecutions.tradeId, trades.id),
				eq(tradeExecutions.kind, ExecutionKind.Exit),
				lt(
					accountDay(tradeExecutions.executedAt, accounts),
					accountDay(tradeScopeDate, accounts),
				),
			),
		);

/** The total of each day over every page, because a day can cross a page. */
export async function loadListDays(userId: string, accounts: AccountFilter[]) {
	const rows = db
		.select({
			day: accountDay(tradeScopeDate, accounts).as("day"),
			netPnl:
				sql<string>`case when ${trades.status} = ${TradeStatus.Closed} then ${trades.netPnl} end`.as(
					"day_net_pnl",
				),
			earlier: sql<string | null>`(${earlierExits(accounts)})`.as("earlier"),
		})
		.from(trades)
		.where(
			and(listOf(userId, accounts), not(sql`coalesce(${isUnclosed}, false)`)),
		)
		.as("rows");
	return db
		.select({
			day: rows.day,
			count: count(),
			netPnl: sum(rows.netPnl),
			earlier: sum(rows.earlier),
		})
		.from(rows)
		.groupBy(rows.day);
}

/** The days on one page, with the reviews that are complete. A review belongs to one account, so several accounts have none. */
export async function withReviews(
	userId: string,
	portfolioId: AccountScope,
	days: Awaited<ReturnType<typeof loadListDays>>,
): Promise<Record<string, ListDay>> {
	if (!days.length) return {};
	const reviews = isAccountGroup(portfolioId)
		? []
		: await db
				.select({ day: reviewPeriods.periodStart })
				.from(reviewPeriods)
				.where(
					and(
						eq(reviewPeriods.userId, userId),
						eq(reviewPeriods.portfolioId, portfolioId),
						eq(reviewPeriods.kind, ReviewKind.Daily),
						eq(reviewPeriods.status, ReviewStatus.Complete),
						inArray(
							reviewPeriods.periodStart,
							days.map(({ day }) => day),
						),
					),
				);
	const reviewed = new Set(reviews.map(({ day }) => day));
	return Object.fromEntries(
		days.map((row) => [
			row.day,
			{
				count: row.count,
				netPnl: row.netPnl === null ? null : Number(row.netPnl),
				earlierPnl: row.earlier === null ? null : Number(row.earlier),
				isReviewed: reviewed.has(row.day),
			},
		]),
	);
}

/** How many trades each filter gives, in one read. */
export async function countLists(userId: string, requests: TradeFilter[]) {
	if (!requests.length) return [];
	const filters = await resolveEach(userId, requests);
	const [row] = await db
		.select(
			Object.fromEntries(
				filters.map((accounts, index) => [
					`filter${index}`,
					countWhere(listOf(userId, accounts)),
				]),
			),
		)
		.from(trades)
		.where(eq(trades.userId, userId));
	return filters.map((_, index) => row[`filter${index}`]);
}
