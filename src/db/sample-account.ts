import { and, eq, gt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { ensureDefaultPortfolio, lockEveryPortfolio } from "@/db/portfolios";
import { buildSampleJournal } from "@/db/sample-journal";
import { isOnlySampleStrategy, isOnlySampleTag } from "@/db/sample-rows";
import {
	cashFlows,
	portfolios,
	reviewPeriods,
	reviewSourceTrades,
	riskRuleVersions,
	savedViews,
	strategies,
	tags,
	trades,
} from "@/db/schema";
import { isUniqueViolation } from "@/db/unique-violation";
import { deleteGcpPrefix, hasStorage, tradeObjectPrefix } from "@/lib/gcp";
import { SAMPLE_TAGS, SAMPLE_TRADES, SampleSetup } from "@/lib/sample-trades";

async function findSample(userId: string) {
	const [sample] = await db
		.select({ id: portfolios.id })
		.from(portfolios)
		.where(and(eq(portfolios.userId, userId), eq(portfolios.isSample, true)));
	return sample as typeof sample | undefined;
}

type IdTable = "portfolios" | "strategies" | "trades" | "review_periods";

/** Ids from the sequence. One statement of a batch cannot read the ids that another one made. */
async function newIds(table: IdTable, count: number) {
	const { rows } = await db.execute<{ id: number }>(
		sql`SELECT nextval(pg_get_serial_sequence(${table}, 'id'))::int AS id FROM generate_series(1, ${count}::int)`,
	);
	return rows.map(({ id }) => id);
}

async function insertSample(userId: string, timeZone: string, now: Date) {
	const [[account], [breakout, pullback], tradeIds, [review]] =
		await Promise.all([
			newIds("portfolios", 1),
			newIds("strategies", 2),
			newIds("trades", SAMPLE_TRADES.length),
			newIds("review_periods", 1),
		]);
	const journal = await buildSampleJournal({
		userId,
		timeZone,
		now,
		ids: {
			account,
			review,
			trades: tradeIds,
			strategies: {
				[SampleSetup.Breakout]: breakout,
				[SampleSetup.Pullback]: pullback,
			},
		},
	});
	await db.batch([
		// First, so a second press waits here for the first one. Then the unique index refuses it.
		db
			.insert(portfolios)
			.values(journal.account),
		db.insert(strategies).values(journal.strategies),
		// A tag that the trader already has stays the tag of the trader.
		db
			.insert(tags)
			.values(
				SAMPLE_TAGS.map((tag) => ({
					...tag,
					userId,
					sampleAccountId: account,
				})),
			)
			.onConflictDoNothing(),
		db.insert(cashFlows).values(journal.deposit),
		db.insert(riskRuleVersions).values(journal.rules),
		db.insert(trades).values(journal.trades),
		db.execute(
			sql`INSERT INTO trade_tags (trade_id, tag_id) SELECT link."tradeId", tags.id FROM jsonb_to_recordset(${JSON.stringify(journal.tradeTags)}::jsonb) AS link("tradeId" int, name text) JOIN tags ON tags.user_id = ${userId} AND lower(tags.name) = lower(link.name)`,
		),
		db.insert(reviewPeriods).values(journal.review),
		db.insert(reviewSourceTrades).values(journal.links),
	]);
	return account;
}

/** Gives the sample account of the user, and makes it when there is none. */
export async function openSample(
	userId: string,
	timeZone: string,
	now = new Date(),
) {
	const existing = await findSample(userId);
	if (existing) return existing.id;
	// The sample is never the only account, so a user without one gets their own first.
	await ensureDefaultPortfolio(userId);
	try {
		return await insertSample(userId, timeZone, now);
	} catch (error) {
		const other = isUniqueViolation(error) && (await findSample(userId));
		if (other) return other.id;
		throw error;
	}
}

/** The pictures that the trader added to a sample trade. An upload raises the edit revision, also when it was not saved. */
async function removePictures(userId: string, portfolioId: number) {
	if (!hasStorage()) return;
	const edited = await db
		.select({ id: trades.id })
		.from(trades)
		.where(
			and(
				eq(trades.userId, userId),
				eq(trades.portfolioId, portfolioId),
				or(
					gt(trades.editRevision, 0),
					sql`jsonb_array_length(coalesce(${trades.screenshots}, '[]'::jsonb)) > 0`,
				),
			),
		);
	await Promise.all(
		edited.map(({ id }) => deleteGcpPrefix(tradeObjectPrefix(userId, id))),
	);
}

/**
 * Deletes the sample account and what belongs to it. The files go first: when that fails, no row
 * is deleted and a retry is safe. The mark goes off a strategy or a tag that stays, by its foreign key.
 */
export async function removeSample(userId: string) {
	const sample = await findSample(userId);
	if (!sample) return;
	await removePictures(userId, sample.id);
	await db.batch([
		// Each write that links a strategy or a tag locks its account, so it is visible after the wait.
		lockEveryPortfolio(userId),
		db
			.delete(savedViews)
			.where(
				and(
					eq(savedViews.userId, userId),
					eq(savedViews.portfolioId, sample.id),
				),
			),
		// The review links stop a delete of their trades.
		db
			.delete(reviewPeriods)
			.where(
				and(
					eq(reviewPeriods.userId, userId),
					eq(reviewPeriods.portfolioId, sample.id),
				),
			),
		db
			.delete(strategies)
			.where(
				and(
					eq(strategies.userId, userId),
					eq(strategies.sampleAccountId, sample.id),
					isOnlySampleStrategy,
				),
			),
		db
			.delete(tags)
			.where(
				and(
					eq(tags.userId, userId),
					eq(tags.sampleAccountId, sample.id),
					isOnlySampleTag,
				),
			),
		db
			.delete(portfolios)
			.where(
				and(
					eq(portfolios.id, sample.id),
					eq(portfolios.userId, userId),
					eq(portfolios.isSample, true),
				),
			),
	]);
}
