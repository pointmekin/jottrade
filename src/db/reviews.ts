import {
	and,
	asc,
	eq,
	exists,
	getTableColumns,
	gt,
	inArray,
	or,
	type SQLWrapper,
	sql,
} from "drizzle-orm";
import { db } from "@/db";
import {
	EMPTY_REVIEW_FIELDS,
	followsAccountDay,
	isReviewDay,
	type ReviewKind,
	type ReviewWindow,
	reviewClock,
	reviewFills,
	summarizeReview,
	tradeInReview,
	windowOf,
} from "@/lib/review";
import {
	currentCashFlowFingerprint,
	currentExecutionFingerprint,
	reviewCashFlowFacts,
	reviewExecutionFacts,
} from "@/lib/review-execution-fingerprint";
import { reviewPeriod } from "@/lib/review-period";
import { tradeDay } from "@/lib/trade-list";
import type { TradeOutcome } from "@/lib/trade-outcome";
import { tradingDay } from "@/lib/trading-day";
import { reviewImportHistory } from "./review-import-history";
import { promiseOf } from "./review-promise";
import {
	cashFlows,
	portfolios,
	reviewPeriods,
	reviewSourceCashFlows,
	reviewSourceTrades,
	tradeExecutions,
	trades,
} from "./schema";
import { liveTrade, positionRow, tradeScopeDate } from "./trade-filter";
import { tradeOutcome } from "./trade-outcome-sql";
import { nearTradingDays } from "./trading-day-sql";

type StoredExecution = typeof tradeExecutions.$inferSelect;
async function fillsByTrade(userId: string, tradeIds: number[]) {
	const byTrade = new Map<number, StoredExecution[]>();
	if (tradeIds.length === 0) return byTrade;
	const rows = await db
		.select()
		.from(tradeExecutions)
		.where(
			and(
				eq(tradeExecutions.userId, userId),
				inArray(tradeExecutions.tradeId, tradeIds),
			),
		)
		.orderBy(asc(tradeExecutions.executedAt), asc(tradeExecutions.sequence));
	for (const row of rows)
		byTrade.set(row.tradeId, [...(byTrade.get(row.tradeId) ?? []), row]);
	return byTrade;
}

export async function reviewAccount(userId: string, portfolioId: number) {
	const [account] = await db
		.select()
		.from(portfolios)
		.where(and(eq(portfolios.id, portfolioId), eq(portfolios.userId, userId)));
	if (!account) throw new Error("Account not found.");
	if (!account.reviewTimezone)
		throw new Error("Choose your review timezone first.");
	return {
		...account,
		clock: { timeZone: account.reviewTimezone, dayEndsAt: account.dayEndsAt },
	};
}
/** The fields of a trade that the review can change, with the revision they need. */
const toRecord = (trade: typeof trades.$inferSelect) => ({
	id: trade.id,
	portfolioId: trade.portfolioId,
	symbol: trade.symbol,
	side: trade.side,
	status: trade.status,
	entryDate: trade.entryDate,
	exitDate: trade.exitDate,
	entryPrice: trade.entryPrice,
	exitPrice: trade.exitPrice,
	initialStopPrice: trade.initialStopPrice,
	managementStopPrice: trade.managementStopPrice,
	initialTargetPrice: trade.initialTargetPrice,
	targetPrice: trade.targetPrice,
	executionCount: trade.executionCount,
	brokerSource: trade.brokerSource,
	quantity: trade.quantity,
	netPnl: trade.netPnl,
	returnPercent: trade.returnPercent,
	mistake: trade.mistake,
	reviewedAt: trade.reviewedAt,
	editRevision: trade.editRevision,
});
type SnapshotTrade = Pick<
	typeof trades.$inferSelect,
	| "id"
	| "symbol"
	| "side"
	| "status"
	| "entryDate"
	| "exitDate"
	| "netPnl"
	| "notes"
	| "mistake"
> & { outcome?: TradeOutcome };
/** What a review keeps of a trade. `fills` are the stored fills, if the trade has any. */
export const reviewTradeSnapshot = async (
	trade: SnapshotTrade,
	fills?: StoredExecution[],
) => ({
	id: trade.id,
	symbol: trade.symbol,
	side: trade.side,
	status: trade.status,
	entryDate: trade.entryDate.toISOString(),
	exitDate: trade.exitDate?.toISOString() ?? null,
	netPnl: trade.netPnl,
	outcome: trade.outcome,
	notes: trade.notes,
	mistake: trade.mistake,
	executionFacts: reviewExecutionFacts(trade),
	executionFingerprint: await currentExecutionFingerprint(trade, fills),
});
export async function loadReviewSources(
	userId: string,
	portfolioId: number,
	window: ReviewWindow,
) {
	const nearWindow = (column: SQLWrapper) =>
		nearTradingDays(
			column,
			{ from: window.periodStart, toExclusive: window.periodEndExclusive },
			reviewClock(window),
		);
	const hasFillNearWindow = and(
		gt(trades.executionCount, 0),
		exists(
			db
				.select({ id: tradeExecutions.id })
				.from(tradeExecutions)
				.where(
					and(
						eq(tradeExecutions.tradeId, trades.id),
						eq(tradeExecutions.userId, userId),
						nearWindow(tradeExecutions.executedAt),
					),
				),
		),
	);
	const [tradeRows, flowRows] = await Promise.all([
		db
			.select({
				...getTableColumns(trades),
				outcome: tradeOutcome,
				lockHash: sql<string>`md5(to_jsonb(${trades})::text)`,
			})
			.from(trades)
			.where(
				and(
					positionRow,
					eq(trades.userId, userId),
					eq(trades.portfolioId, portfolioId),
					or(nearWindow(tradeScopeDate), hasFillNearWindow),
				),
			)
			.orderBy(trades.id),
		db
			.select({
				...getTableColumns(cashFlows),
				lockHash: sql<string>`md5(to_jsonb(${cashFlows})::text)`,
			})
			.from(cashFlows)
			.where(
				and(
					eq(cashFlows.userId, userId),
					eq(cashFlows.portfolioId, portfolioId),
					nearWindow(cashFlows.occurredAt),
				),
			)
			.orderBy(cashFlows.id),
	]);
	const allFills = await fillsByTrade(
		userId,
		tradeRows.filter((t) => t.executionCount > 0).map((t) => t.id),
	);
	const selectedTrades = tradeRows.flatMap((trade) => {
		const stored = allFills.get(trade.id);
		const fills = stored && reviewFills(trade, stored, window);
		return tradeInReview(trade, window, fills)
			? [{ ...trade, stored, fills }]
			: [];
	});
	const selectedFlows = flowRows.filter((flow) =>
		isReviewDay(tradingDay(flow.occurredAt, reviewClock(window)), window),
	);
	const tradeSnapshotsPromise = Promise.all(
		selectedTrades.map(async (trade) => ({
			...(await reviewTradeSnapshot(trade, trade.stored)),
			...(trade.fills && { fills: trade.fills }),
		})),
	);
	const flowSnapshotsPromise = Promise.all(
		selectedFlows.map(async (flow) => ({
			id: flow.id,
			occurredAt: flow.occurredAt.toISOString(),
			amount: flow.amount,
			kind: flow.kind,
			note: flow.note,
			brokerFacts: reviewCashFlowFacts(flow),
			executionFingerprint: await currentCashFlowFingerprint(flow),
		})),
	);
	const [tradeSnapshots, flowSnapshots] = await Promise.all([
		tradeSnapshotsPromise,
		flowSnapshotsPromise,
	]);
	return {
		trades: tradeSnapshots,
		records: selectedTrades.map(toRecord),
		flows: flowSnapshots,
		tradeSignatures: selectedTrades.map((t) => [t.id, t.lockHash]),
		flowSignatures: selectedFlows.map((f) => [f.id, f.lockHash]),
		results: summarizeReview(tradeSnapshots, flowSnapshots),
	};
}
/**
 * Only the fills that the draft had: a position can have others on other days.
 * After two changes of the day, a draft can have a fill from the day between
 * them, which is not stored. Then 12:00 and 11:00, the first and the last end
 * of a day, find each fill that some end of the day puts in the review.
 */
function fillsOfDraft(
	trade: Parameters<typeof reviewFills>[0],
	fills: Parameters<typeof reviewFills>[1],
	before: ReviewWindow,
) {
	const own = reviewFills(trade, fills, before);
	if (own.length) return own;
	return [12, 11].flatMap((dayEndsAtSnapshot) =>
		reviewFills(trade, fills, { ...before, dayEndsAtSnapshot }),
	);
}
/** The days on which the trades of a draft count now, when these days are not in the review. */
async function daysOfTrades(
	userId: string,
	ids: number[],
	{ before, now }: { before: ReviewWindow; now: ReviewWindow },
) {
	if (!ids.length) return [];
	const [rows, allFills] = await Promise.all([
		db
			.select({
				id: trades.id,
				status: trades.status,
				entryDate: trades.entryDate,
				exitDate: trades.exitDate,
				netPnl: trades.netPnl,
			})
			.from(trades)
			.where(
				and(liveTrade, eq(trades.userId, userId), inArray(trades.id, ids)),
			),
		fillsByTrade(userId, ids),
	]);
	const clock = reviewClock(now);
	const days = new Map<string, number>();
	for (const row of rows) {
		const fills = allFills.get(row.id);
		const own = fills
			? fillsOfDraft(row, fills, before).map(({ executedAt }) =>
					tradingDay(new Date(executedAt), clock),
				)
			: [tradeDay(row, clock)];
		for (const day of new Set(own))
			if (!isReviewDay(day, now)) days.set(day, (days.get(day) ?? 0) + 1);
	}
	return [...days]
		.map(([day, count]) => ({ day, trades: count }))
		.sort((a, b) => a.day.localeCompare(b.day));
}
type ReviewScope = { portfolioId: number; kind: ReviewKind; start: string };
export async function findReview(userId: string, scope: ReviewScope) {
	const [review] = await db
		.select()
		.from(reviewPeriods)
		.where(
			and(
				eq(reviewPeriods.userId, userId),
				eq(reviewPeriods.portfolioId, scope.portfolioId),
				eq(reviewPeriods.kind, scope.kind),
				eq(reviewPeriods.periodStart, scope.start),
			),
		);
	return review as typeof review | undefined;
}
export async function readReview(userId: string, scope: ReviewScope) {
	const [account, existing] = await Promise.all([
		reviewAccount(userId, scope.portfolioId),
		findReview(userId, scope),
	]);
	const window: ReviewWindow = existing
		? windowOf(existing, account.clock)
		: {
				...reviewPeriod(scope.start, scope.kind, account.reviewWeekStartsOn),
				timezoneSnapshot: account.clock.timeZone,
				dayEndsAtSnapshot: account.clock.dayEndsAt,
			};
	const sourcesRead = loadReviewSources(userId, scope.portfolioId, window);
	const promiseRead = promiseOf(userId, scope, window.periodStart, existing);
	const linksRead = existing
		? Promise.all([
				db
					.select()
					.from(reviewSourceTrades)
					.where(eq(reviewSourceTrades.reviewId, existing.id)),
				db
					.select()
					.from(reviewSourceCashFlows)
					.where(eq(reviewSourceCashFlows.reviewId, existing.id)),
			])
		: Promise.resolve([[], []] as const);
	const [sources, promise, [tradeLinks, flowLinks]] = await Promise.all([
		sourcesRead,
		promiseRead,
		linksRead,
	]);
	const movedDays =
		existing && followsAccountDay(existing, account.clock)
			? await daysOfTrades(
					userId,
					tradeLinks.map((link) => link.tradeId),
					{ before: existing, now: window },
				)
			: [];
	const importChanges = await reviewImportHistory(
		userId,
		scope.portfolioId,
		[
			...new Set([
				...sources.trades.map((t) => t.id),
				...tradeLinks.map((t) => t.tradeId),
			]),
		],
		[
			...new Set([
				...sources.flows.map((f) => f.id),
				...flowLinks.map((f) => f.cashFlowId),
			]),
		],
	);
	return {
		importChanges,
		period: existing,
		window,
		/** The day of the account now. The review can have another one. */
		accountDay: account.clock,
		/** Where the other trades of a draft count, after the day of the account changed. */
		movedDays,
		fields: existing ?? EMPTY_REVIEW_FIELDS,
		revision: existing?.revision ?? 0,
		currency: existing?.currencySnapshot ?? account.currency ?? "USD",
		liveCurrency: account.currency ?? "USD",
		promise,
		commitmentKept: existing?.commitmentKept ?? null,
		sources,
		tradeLinks,
		flowLinks,
		weekStartsOn: existing?.weekStartsOnSnapshot ?? account.reviewWeekStartsOn,
	};
}
