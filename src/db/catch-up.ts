import {
	and,
	asc,
	desc,
	eq,
	getTableColumns,
	inArray,
	isNotNull,
	isNull,
	sql,
} from "drizzle-orm";
import { db } from "@/db";
import { CATCH_UP_ROUND_SIZE, mistakesByUse } from "@/lib/catch-up";
import { ReviewKind, ReviewStatus } from "@/lib/review";
import { currentExecutionFingerprint } from "@/lib/review-execution-fingerprint";
import { brokenRulesOf } from "@/lib/risk-rule-evaluation";
import { evaluateTradeNow } from "@/lib/risk-rule-trade-check";
import { type DayClock, tradingDay } from "@/lib/trading-day";
import { inReviewQueue, realizedAtSql } from "./review-queue";
import { loadComplianceHistory } from "./risk-rule-compliance";
import { inOwnAccount } from "./sample-rows";
import { reviewPeriods, trades } from "./schema";
import { positionRow } from "./trade-filter";
import { zonedDay } from "./trading-day-sql";

type StoredTrade = typeof trades.$inferSelect;

type CatchUpScope = {
	userId: string;
	portfolioId: number;
	/** The trades that the trader keeps for later on this device. */
	later: number[];
	/** The day of the reviews. */
	clock: DayClock;
};

/** What one card shows and what its answers need. */
async function toCard(trade: StoredTrade) {
	return {
		id: trade.id,
		portfolioId: trade.portfolioId,
		symbol: trade.symbol,
		side: trade.side,
		status: trade.status,
		entryDate: trade.entryDate,
		exitDate: trade.exitDate,
		entryPrice: trade.entryPrice,
		exitPrice: trade.exitPrice,
		targetPrice: trade.targetPrice,
		initialTargetPrice: trade.initialTargetPrice,
		initialStopPrice: trade.initialStopPrice,
		managementStopPrice: trade.managementStopPrice,
		initialRiskAmount: trade.initialRiskAmount,
		initialRiskSnapshot: trade.initialRiskSnapshot,
		executionCount: trade.executionCount,
		quantity: trade.quantity,
		netPnl: trade.netPnl,
		returnPercent: trade.returnPercent,
		brokerSource: trade.brokerSource,
		mistake: trade.mistake,
		notes: trade.notes,
		annotationRevision: trade.annotationRevision,
		fingerprint: await currentExecutionFingerprint(trade),
	};
}
export type CatchUpCard = Awaited<ReturnType<typeof toCard>>;

// PostgreSQL does not order by a constant, so no trade for later is not a plain `false`.
const isLater = (later: number[]) =>
	later.length ? inArray(trades.id, later) : isNull(trades.id);

const waiting = ({ userId, portfolioId }: CatchUpScope) =>
	inReviewQueue({ userId, portfolioId, openTrades: false });

/** An imported trade has no stored check, so it gets the check of today's data. */
async function readBrokenRules(scope: CatchUpScope, rows: StoredTrade[]) {
	const history = rows.some((trade) => !trade.ruleCheck)
		? await loadComplianceHistory(scope.userId, scope.portfolioId)
		: null;
	return new Map(
		rows.map((trade) => {
			const check =
				trade.ruleCheck ?? (history && evaluateTradeNow(history, trade.id));
			return [trade.id, brokenRulesOf(check?.outcomes ?? [])];
		}),
	);
}

const readMistakesByUse = async (userId: string) =>
	mistakesByUse(
		await db
			.select({
				mistake: trades.mistake,
				count: sql<number>`count(*)`.mapWith(Number),
			})
			.from(trades)
			.where(
				and(
					positionRow,
					eq(trades.userId, userId),
					isNotNull(trades.mistake),
					inOwnAccount(trades.portfolioId),
				),
			)
			.groupBy(trades.mistake),
	);

/**
 * The newest day comes first, because the trader still remembers it. Inside a
 * day the trades run as they happened, because a trade after a loss only makes
 * sense after the loss.
 */
const roundOrder = (scope: CatchUpScope) => [
	sql`${isLater(scope.later)} asc`,
	desc(zonedDay(realizedAtSql, scope.clock)),
	asc(trades.entryDate),
	asc(trades.id),
];

/** The results of the trades that the next round shows, for the picture on its entries. */
export const readCatchUpNext = (scope: CatchUpScope) =>
	db
		.select({ id: trades.id, netPnl: trades.netPnl })
		.from(trades)
		.where(and(positionRow, waiting(scope)))
		.orderBy(...roundOrder(scope))
		.limit(CATCH_UP_ROUND_SIZE);

/** The next trades to review. */
export async function readCatchUpRound(scope: CatchUpScope) {
	const later = isLater(scope.later);
	const [rows, mistakes] = await Promise.all([
		db
			.select({
				trade: getTableColumns(trades),
				isLater: sql<boolean>`${later}`,
				freshCount:
					sql<number>`count(*) filter (where not ${later}) over ()`.mapWith(
						Number,
					),
				lastId: sql<number>`max(${trades.id}) over ()`.mapWith(Number),
			})
			.from(trades)
			.where(and(positionRow, waiting(scope)))
			.orderBy(...roundOrder(scope))
			.limit(CATCH_UP_ROUND_SIZE),
		readMistakesByUse(scope.userId),
	]);
	const broken = await readBrokenRules(
		scope,
		rows.map(({ trade }) => trade),
	);
	const cards = await Promise.all(
		rows.map(async ({ trade }) => ({
			...(await toCard(trade)),
			day: tradingDay(trade.exitDate ?? trade.entryDate, scope.clock),
			/** Reviewed once, and then the execution changed. */
			isChanged: trade.reviewedAt !== null,
			brokenRules: broken.get(trade.id) ?? [],
		})),
	);
	const freshCount = rows[0]?.freshCount ?? 0;
	return {
		cards,
		mistakes,
		/** Trades after this round, without the ones for later. */
		moreCount: freshCount - rows.filter((row) => !row.isLater).length,
		/** A waiting trade with a higher id arrived after the round started. */
		lastId: rows[0]?.lastId ?? 0,
	};
}

export async function readCatchUpCard(
	userId: string,
	portfolioId: number,
	id: number,
) {
	const [trade] = await db
		.select()
		.from(trades)
		.where(
			and(
				positionRow,
				eq(trades.id, id),
				eq(trades.userId, userId),
				eq(trades.portfolioId, portfolioId),
			),
		);
	return trade ? toCard(trade) : null;
}

/** What is left after a round, and the newest past day of it that only needs its review. */
export async function readCatchUpEnd(
	scope: CatchUpScope,
	{ lastId, days }: { lastId: number; days: string[] },
) {
	const fresh = sql`not ${isLater(scope.later)}`;
	const day = zonedDay(realizedAtSql, scope.clock);
	const today = tradingDay(new Date(), scope.clock);
	const past = days.filter((one) => one < today);
	const [[counts], openDays, finished] = await Promise.all([
		db
			.select({
				waiting: sql<number>`count(*) filter (where ${fresh})`.mapWith(Number),
				arrived:
					sql<number>`count(*) filter (where ${fresh} and ${trades.id} > ${lastId})`.mapWith(
						Number,
					),
			})
			.from(trades)
			.where(and(positionRow, waiting(scope))),
		past.length
			? db
					.selectDistinct({ day })
					.from(trades)
					.where(and(positionRow, waiting(scope), inArray(day, past)))
			: [],
		past.length
			? db
					.select({ day: reviewPeriods.periodStart })
					.from(reviewPeriods)
					.where(
						and(
							eq(reviewPeriods.userId, scope.userId),
							eq(reviewPeriods.portfolioId, scope.portfolioId),
							eq(reviewPeriods.kind, ReviewKind.Daily),
							eq(reviewPeriods.status, ReviewStatus.Complete),
							inArray(reviewPeriods.periodStart, past),
						),
					)
			: [],
	]);
	const notReady = new Set([...openDays, ...finished].map((one) => one.day));
	const [readyDay = null] = past
		.filter((one) => !notReady.has(one))
		.sort((a, b) => b.localeCompare(a));
	return { ...counts, readyDay };
}
