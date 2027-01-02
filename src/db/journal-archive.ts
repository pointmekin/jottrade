import { and, eq, isNull, not } from "drizzle-orm";
import { db } from "@/db";
import {
	inOwnAccount,
	isOnlySampleStrategy,
	isOnlySampleTag,
} from "@/db/sample-rows";
import {
	cashFlows,
	importFormats,
	portfolios,
	propEntries,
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
	tradeTemplateDefaults,
	tradeTemplates,
} from "@/db/schema";
import { liveTrade } from "@/db/trade-filter";
import { loadSessions } from "@/db/trading-sessions";

function withoutUserId<Row extends { userId: string }>(
	row: Row,
): Omit<Row, "userId"> {
	const copy: Partial<Row> = { ...row };
	delete copy.userId;
	return copy as Omit<Row, "userId">;
}

async function loadTemplateTables(userId: string) {
	const ownTemplate = and(
		eq(tradeTemplates.userId, userId),
		isNull(tradeTemplates.sampleAccountId),
	);
	const [templates, defaults] = await Promise.all([
		db
			.select()
			.from(tradeTemplates)
			.where(ownTemplate)
			.orderBy(tradeTemplates.id),
		db
			.select({ link: tradeTemplateDefaults })
			.from(tradeTemplateDefaults)
			.innerJoin(
				tradeTemplates,
				eq(tradeTemplateDefaults.templateId, tradeTemplates.id),
			)
			.where(ownTemplate),
	]);
	return {
		tradeTemplates: templates.map(({ sampleAccountId: _, ...template }) =>
			withoutUserId(template),
		),
		tradeTemplateDefaults: defaults.map((row) => row.link),
	};
}

async function loadSettingTables(userId: string) {
	const [symbols, formats, views, ruleVersions, tradingSessions] =
		await Promise.all([
			db
				.select()
				.from(savedSymbols)
				.where(eq(savedSymbols.userId, userId))
				.orderBy(savedSymbols.id),
			db
				.select()
				.from(importFormats)
				.where(eq(importFormats.userId, userId))
				.orderBy(importFormats.id),
			db
				.select()
				.from(savedViews)
				.where(
					and(
						eq(savedViews.userId, userId),
						inOwnAccount(savedViews.portfolioId),
					),
				)
				.orderBy(savedViews.id),
			db
				.select()
				.from(riskRuleVersions)
				.where(
					and(
						eq(riskRuleVersions.userId, userId),
						inOwnAccount(riskRuleVersions.portfolioId),
					),
				)
				.orderBy(riskRuleVersions.id),
			loadSessions(userId),
		]);
	return {
		savedSymbols: symbols.map(withoutUserId),
		importFormats: formats.map(withoutUserId),
		savedViews: views.map(withoutUserId),
		riskRuleVersions: ruleVersions.map(withoutUserId),
		tradingSessions,
	};
}

async function loadReviewTables(userId: string) {
	const ownReview = and(
		eq(reviewPeriods.userId, userId),
		inOwnAccount(reviewPeriods.portfolioId),
	);
	const [reviews, sourceTrades, sourceCashFlows] = await Promise.all([
		db.select().from(reviewPeriods).where(ownReview).orderBy(reviewPeriods.id),
		db
			.select({ link: reviewSourceTrades })
			.from(reviewSourceTrades)
			.innerJoin(
				reviewPeriods,
				eq(reviewSourceTrades.reviewId, reviewPeriods.id),
			)
			.where(ownReview),
		db
			.select({ link: reviewSourceCashFlows })
			.from(reviewSourceCashFlows)
			.innerJoin(
				reviewPeriods,
				eq(reviewSourceCashFlows.reviewId, reviewPeriods.id),
			)
			.where(ownReview),
	]);
	return {
		reviews: reviews.map(withoutUserId),
		reviewSourceTrades: sourceTrades.map((row) => row.link),
		reviewSourceCashFlows: sourceCashFlows.map((row) => row.link),
	};
}

/**
 * Reads only rows the user owns; credentials and sessions live in other tables and are never read.
 * A trade in the bin is left out, with its fills and its tags. So is the sample account, with
 * each strategy and tag of the sample that no trade of another account uses.
 * A table with an id is read in its order, because PostgreSQL can move a row after an update.
 */
export async function loadArchiveTables(userId: string) {
	const [
		accountRows,
		tradeRows,
		cashFlowRows,
		propEntryRows,
		strategyRows,
		tagRows,
		tradeTagRows,
		tradeExecutionRows,
		reviewTables,
		templateTables,
		settingTables,
	] = await Promise.all([
		db
			.select()
			.from(portfolios)
			.where(and(eq(portfolios.userId, userId), eq(portfolios.isSample, false)))
			.orderBy(portfolios.id),
		db
			.select()
			.from(trades)
			.where(
				and(
					liveTrade,
					eq(trades.userId, userId),
					inOwnAccount(trades.portfolioId),
				),
			)
			.orderBy(trades.id),
		db
			.select()
			.from(cashFlows)
			.where(
				and(eq(cashFlows.userId, userId), inOwnAccount(cashFlows.portfolioId)),
			)
			.orderBy(cashFlows.id),
		db
			.select()
			.from(propEntries)
			.where(
				and(
					eq(propEntries.userId, userId),
					inOwnAccount(propEntries.portfolioId),
				),
			)
			.orderBy(propEntries.id),
		db
			.select()
			.from(strategies)
			.where(and(eq(strategies.userId, userId), not(isOnlySampleStrategy)))
			.orderBy(strategies.id),
		db
			.select()
			.from(tags)
			.where(and(eq(tags.userId, userId), not(isOnlySampleTag)))
			.orderBy(tags.id),
		db
			.select({ link: tradeTags })
			.from(tradeTags)
			.innerJoin(tags, eq(tradeTags.tagId, tags.id))
			.innerJoin(trades, and(liveTrade, eq(tradeTags.tradeId, trades.id)))
			.where(and(eq(tags.userId, userId), inOwnAccount(trades.portfolioId)))
			.orderBy(tradeTags.tradeId, tradeTags.tagId),
		db
			.select({ fill: tradeExecutions })
			.from(tradeExecutions)
			.innerJoin(trades, and(liveTrade, eq(tradeExecutions.tradeId, trades.id)))
			.where(
				and(
					eq(tradeExecutions.userId, userId),
					inOwnAccount(tradeExecutions.portfolioId),
				),
			)
			.orderBy(tradeExecutions.id),
		loadReviewTables(userId),
		loadTemplateTables(userId),
		loadSettingTables(userId),
	]);
	return {
		accounts: accountRows.map(({ isSample: _, ...account }) =>
			withoutUserId(account),
		),
		trades: tradeRows.map(({ clientDraftId: _, deletedAt: __, ...trade }) =>
			withoutUserId(trade),
		),
		cashFlows: cashFlowRows.map(withoutUserId),
		propEntries: propEntryRows.map(withoutUserId),
		strategies: strategyRows.map(({ sampleAccountId: _, ...strategy }) =>
			withoutUserId(strategy),
		),
		...reviewTables,
		...templateTables,
		...settingTables,
		tags: tagRows.map(({ sampleAccountId: _, ...tag }) => withoutUserId(tag)),
		tradeTags: tradeTagRows.map((row) => row.link),
		tradeExecutions: tradeExecutionRows.map((row) => withoutUserId(row.fill)),
	};
}
