import { setTimeout as sleep } from "node:timers/promises";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Broker } from "@/lib/broker";
import { ImportKind } from "@/lib/import-batch";
import { ReviewKind, ReviewStatus } from "@/lib/review";
import { reviewChanges } from "@/lib/review-discrepancies";
import { SAMPLE_TRADES } from "@/lib/sample-trades";
import { TradeStatus } from "@/lib/trade";
import { TagColor } from "@/lib/trade-tag";
import { type BinFixture, openBinFixture } from "./trade-bin-fixture";

// Runs in `npm run verify` on the seeded database.
const session = vi.hoisted(() => ({ userId: "" }));
const writes = vi.hoisted(() => ({ isLastBroken: false }));
const gcp = vi.hoisted(() => ({
	hasStorage: () => true,
	deleteGcpPrefix: vi.fn(async (_prefix: string) => {}),
}));
vi.mock("@/lib/auth", () => ({ requireUserId: async () => session.userId }));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));
vi.mock("@/lib/gcp", async (importOriginal) => ({
	...(await importOriginal<object>()),
	...gcp,
}));
vi.mock("@/db/sample-journal", async (importOriginal) => {
	const real = await importOriginal<typeof import("@/db/sample-journal")>();
	return {
		...real,
		buildSampleJournal: async (
			...args: Parameters<typeof real.buildSampleJournal>
		) => {
			const journal = await real.buildSampleJournal(...args);
			if (!writes.isLastBroken) return journal;
			// The links are the last statement. No trade has this ID.
			const links = journal.links.map((link) => ({ ...link, tradeId: -1 }));
			return { ...journal, links };
		},
	};
});

const ZONE = "Asia/Bangkok";

describe.skipIf(!process.env.VERIFY_DATABASE_URL)("the sample account", () => {
	let fixture: BinFixture;
	let sample: typeof import("@/server/sampleAccountActions");
	let accounts: typeof import("@/server/portfolioActions");
	let tags: typeof import("@/server/tagActions");
	let strategies: typeof import("@/server/strategyActions");

	beforeAll(async () => {
		fixture = await openBinFixture(session);
		sample = await import("@/server/sampleAccountActions");
		accounts = await import("@/server/portfolioActions");
		tags = await import("@/server/tagActions");
		strategies = await import("@/server/strategyActions");
	});
	afterAll(() => fixture.close());

	const press = async () =>
		(await sample.openSampleAccount({ data: { timeZone: ZONE } })).accountId;

	/** Every row of the user, from each table that names a user, and from the tables between them. */
	async function rowsOfUser() {
		const { db, orm } = fixture;
		const { sql } = orm;
		const { userId } = session;
		const named = await db.execute<{ name: string }>(
			sql`SELECT table_name AS name FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'user_id' ORDER BY 1`,
		);
		const reads = named.rows.map(({ name }) => ({
			name,
			where: sql`row.user_id = ${userId}`,
		}));
		const ofReview = sql`row.review_id IN (SELECT id FROM review_periods WHERE user_id = ${userId})`;
		reads.push(
			{ name: "review_source_trades", where: ofReview },
			{ name: "review_source_cash_flows", where: ofReview },
			{
				name: "trade_tags",
				where: sql`row.trade_id IN (SELECT id FROM trades WHERE user_id = ${userId}) OR row.tag_id IN (SELECT id FROM tags WHERE user_id = ${userId})`,
			},
		);
		const tables = await Promise.all(
			reads.map(async ({ name, where }) => {
				const { rows } = await db.execute<{ row: unknown }>(
					sql`SELECT to_jsonb(row) AS row FROM ${sql.identifier(name)} row WHERE ${where} ORDER BY to_jsonb(row)::text`,
				);
				return [name, rows.map(({ row }) => row)] as const;
			}),
		);
		return Object.fromEntries(tables);
	}

	/** A trader with an account, a strategy, a tag with a name that the sample also has, a review and a view. */
	async function newTrader() {
		const own = await fixture.newTrade();
		const { db, schema } = fixture;
		await accounts.ensureDefaultAccount();
		await strategies.createStrategy({
			data: { name: "My own setup", criteria: [] },
		});
		const tag = await tags.createTag({
			data: { name: "news", color: TagColor.Gray },
		});
		await db
			.insert(schema.tradeTags)
			.values({ tradeId: own.id, tagId: tag.id });
		const { saveReviewPeriod } = await import("@/server/reviewActions");
		const { EMPTY_REVIEW_FIELDS } = await import("@/lib/review");
		await saveReviewPeriod({
			data: {
				portfolioId: own.portfolioId,
				kind: ReviewKind.Daily,
				start: "2026-09-01",
				expectedRevision: 0,
				complete: true,
				fields: EMPTY_REVIEW_FIELDS,
			},
		});
		await db.insert(schema.savedViews).values({
			userId: session.userId,
			portfolioId: own.portfolioId,
			name: "Mine",
			scope: {},
		});
		return own;
	}

	const sampleStrategies = async () => {
		const { db, schema, orm } = fixture;
		return db
			.select()
			.from(schema.strategies)
			.where(
				orm.and(
					orm.eq(schema.strategies.userId, session.userId),
					orm.isNotNull(schema.strategies.sampleAccountId),
				),
			);
	};

	it("leaves every row of the trader as it was, after the removal", async () => {
		await newTrader();
		const before = await rowsOfUser();
		expect(before.trades).toHaveLength(1);
		const id = await press();
		const during = await rowsOfUser();
		expect(during.trades).toHaveLength(1 + SAMPLE_TRADES.length);
		expect(during.strategies).toHaveLength(3);
		expect(during.review_periods).toHaveLength(2);
		expect(during.risk_rule_versions).toHaveLength(1);
		// "News" is the tag of the trader in another letter case, so only one tag is new.
		expect(during.tags).toHaveLength(2);
		expect(during.trade_tags.length).toBeGreaterThan(1);

		// The trader also uses the sample before the removal.
		const { db, schema, orm } = fixture;
		await db.insert(schema.savedViews).values({
			userId: session.userId,
			portfolioId: id,
			name: "Of the sample",
			scope: {},
		});
		const [first, second] = await db
			.select({ id: schema.trades.id })
			.from(schema.trades)
			.where(orm.eq(schema.trades.portfolioId, id));
		await db
			.update(schema.trades)
			.set({ deletedAt: new Date(), screenshots: ["https://a.test/a.png"] })
			.where(orm.eq(schema.trades.id, first.id));
		await db
			.update(schema.trades)
			.set({ editRevision: 1 })
			.where(orm.eq(schema.trades.id, second.id));
		gcp.deleteGcpPrefix.mockClear();

		await sample.removeSampleAccount();
		expect(await rowsOfUser()).toEqual(before);
		expect(gcp.deleteGcpPrefix.mock.calls.flat().sort()).toEqual(
			[first.id, second.id]
				.map((tradeId) => `trades/${session.userId}/${tradeId}/`)
				.sort(),
		);
		await sample.removeSampleAccount();
		expect(await rowsOfUser()).toEqual(before);
	});

	it("deletes no row when a picture cannot be deleted", async () => {
		await newTrader();
		const id = await press();
		const { db, schema, orm } = fixture;
		await db
			.update(schema.trades)
			.set({ editRevision: 1 })
			.where(orm.eq(schema.trades.portfolioId, id));
		const during = await rowsOfUser();
		gcp.deleteGcpPrefix.mockRejectedValueOnce(new Error("storage is down"));
		await expect(sample.removeSampleAccount()).rejects.toThrow("storage");
		expect(await rowsOfUser()).toEqual(during);
	});

	it("keeps a strategy and a tag that a trade of another account uses, also in the bin", async () => {
		const own = await newTrader();
		await press();
		const { db, schema, orm } = fixture;
		const { eq } = orm;
		const [used, binned] = await sampleStrategies();
		const [tag] = await db
			.select()
			.from(schema.tags)
			.where(
				orm.and(
					eq(schema.tags.userId, session.userId),
					orm.isNotNull(schema.tags.sampleAccountId),
				),
			);
		const second = await fixture.newTrade(
			{ setupId: binned.id },
			own.portfolioId,
		);
		await fixture.remove(second.id);
		await db
			.update(schema.trades)
			.set({ setupId: used.id })
			.where(eq(schema.trades.id, own.id));
		await db
			.insert(schema.tradeTags)
			.values({ tradeId: own.id, tagId: tag.id });

		await sample.removeSampleAccount();
		const after = await rowsOfUser();
		expect(after.strategies).toHaveLength(3);
		expect(after.tags).toHaveLength(2);
		expect(await sampleStrategies()).toEqual([]);
		expect((await fixture.read(own.id))?.setupId).toBe(used.id);
		expect((await fixture.read(second.id))?.setupId).toBe(binned.id);
		expect(after.trade_tags).toHaveLength(2);
	});

	it("keeps a strategy that a trade takes while the removal waits", async () => {
		const own = await newTrader();
		await press();
		const [strategy] = await sampleStrategies();
		const { Client } = await import("pg");
		const other = new Client({ connectionString: process.env.DATABASE_URL });
		await other.connect();
		try {
			// As each write that links a strategy to a trade does: it locks the account first.
			await other.query("BEGIN");
			await other.query("SELECT 1 FROM portfolios WHERE id = $1 FOR UPDATE", [
				own.portfolioId,
			]);
			await other.query("UPDATE trades SET setup_id = $1 WHERE id = $2", [
				strategy.id,
				own.id,
			]);
			const removal = sample.removeSampleAccount();
			await sleep(200);
			await other.query("COMMIT");
			await removal;
		} finally {
			await other.end();
		}
		expect((await fixture.read(own.id))?.setupId).toBe(strategy.id);
		expect((await rowsOfUser()).portfolios).toHaveLength(1);
	});

	it("keeps a tag that the trader asked for by name", async () => {
		await newTrader();
		await press();
		await tags.createTag({ data: { name: "a+ setup", color: TagColor.Gray } });
		await sample.removeSampleAccount();
		expect((await tags.getTags()).map(({ name }) => name)).toEqual([
			"A+ setup",
			"news",
		]);
	});

	it("makes one account for many presses at the same moment", async () => {
		await fixture.newUser();
		const ids = await Promise.all([press(), press(), press(), press()]);
		expect(new Set(ids).size).toBe(1);
		expect(await press()).toBe(ids[0]);
		const rows = await rowsOfUser();
		expect(rows.trades).toHaveLength(SAMPLE_TRADES.length);
		expect(rows.strategies).toHaveLength(2);
		expect(rows.tags).toHaveLength(2);
		// The trader had no account, so they also got their own one, which is the default.
		const listed = await accounts.getAccounts();
		expect(
			listed.map(({ isSample, isDefault }) => ({ isSample, isDefault })),
		).toEqual([
			{ isSample: false, isDefault: true },
			{ isSample: true, isDefault: false },
		]);
	});

	it("leaves no part when the last write fails", async () => {
		await newTrader();
		const before = await rowsOfUser();
		writes.isLastBroken = true;
		await expect(press()).rejects.toThrow();
		writes.isLastBroken = false;
		expect(await rowsOfUser()).toEqual(before);
		await press();
		expect((await rowsOfUser()).trades).toHaveLength(1 + SAMPLE_TRADES.length);
	});

	it("does not remove the sample of another trader", async () => {
		await fixture.newUser();
		await press();
		const first = session.userId;
		const before = await rowsOfUser();
		await newTrader();
		await sample.removeSampleAccount();
		session.userId = first;
		expect(await rowsOfUser()).toEqual(before);
	});

	it("is not in All accounts, the archive or the checklist", async () => {
		const own = await newTrader();
		const { exportArchive } = await import("@/server/exportActions");
		const { getOnboarding } = await import("@/server/onboardingActions");
		const read = async () => {
			const { json } = await exportArchive();
			const archive = JSON.parse(json);
			delete archive.exportedAt;
			return { archive, onboarding: await getOnboarding() };
		};
		const before = await read();
		const id = await press();
		expect(await read()).toEqual(before);
		expect(JSON.stringify(before.archive)).toContain(
			"The sample account and its invented trades are never in this file.",
		);
		expect(JSON.stringify(before.archive)).not.toMatch(
			/isSample|sampleAccountId/,
		);

		// A changed request that names the sample adds nothing.
		const { getHomeTrades } = await import("@/server/homeActions");
		const all = await getHomeTrades({
			data: {
				portfolioId: { currency: "USD", ids: [own.portfolioId, id] },
			},
		} as never);
		expect(all.count).toBe(1);
	});

	it("does not finish a step of the checklist for a new trader", async () => {
		const { getOnboarding } = await import("@/server/onboardingActions");
		await fixture.newUser();
		await press();
		expect((await getOnboarding()).facts).toEqual({
			isAccountConfigured: false,
			hasFunding: false,
			hasTrades: false,
			hasCompletedReview: false,
		});
	});

	it("refuses an import, a broker, an AI tool and a move of a trade", async () => {
		const own = await newTrader();
		const id = await press();
		const { stageImport } = await import("@/server/importActions");
		const { stageStatement } = await import("@/server/statementActions");
		const { connectBroker } = await import("@/server/brokerActions");
		const { updateTrade } = await import("@/server/tradeActions");
		const { createConnection } = await import("@/ai/connections");
		const refused = "holds only invented trades";
		await expect(
			stageImport({
				data: {
					portfolioId: id,
					kind: ImportKind.Trades,
					fileName: "mine.csv",
					sourceCurrency: "USD",
					csv: "ticket\n1",
				},
			}),
		).rejects.toThrow(refused);
		await expect(
			stageStatement({
				data: {
					portfolioId: id,
					fileName: "mine.pdf",
					statement: {
						accountNumber: "1",
						currency: "USD",
						from: "2026-09-01",
						to: "2026-09-30",
						balance: "0",
						trades: [],
						entries: [],
						openTrades: 0,
						cancelledOrders: 0,
					},
				},
			}),
		).rejects.toThrow(refused);
		await expect(
			connectBroker({
				data: {
					broker: Broker.Exness,
					accountId: "123456",
					apiKey: "invented-key",
					privateKey: "ab".repeat(64),
					portfolioId: id,
				},
			} as never),
		).rejects.toThrow(refused);
		await expect(
			createConnection({
				accountIds: [own.portfolioId, id],
				userId: session.userId,
			} as never),
		).rejects.toThrow("Account not found.");
		// Without a stop, because the plan of a trade already stops a move.
		const invented = await fixture.newTrade({}, id);
		const moves = [
			{ from: own.id, to: id },
			{ from: invented.id, to: own.portfolioId },
		];
		for (const { from, to } of moves) {
			const trade = await fixture.read(from);
			await expect(
				updateTrade({
					data: {
						id: from,
						portfolioId: to,
						expectedRevision: trade?.editRevision,
					},
				} as never),
			).rejects.toThrow("into or out of the sample account");
		}
	});

	it("can be deleted as an account, with its name, also after a rename", async () => {
		await newTrader();
		const before = await rowsOfUser();
		const id = await press();
		const { db, schema, orm } = fixture;
		await db
			.update(schema.portfolios)
			.set({ name: "Renamed" })
			.where(orm.eq(schema.portfolios.id, id));
		await accounts.deleteAccount({ data: { id, confirmName: "Renamed" } });
		expect(await rowsOfUser()).toEqual(before);
	});

	it("fills the pages: a finished review without a change, and trades that wait", async () => {
		await fixture.newUser();
		const id = await press();
		const { db, schema, orm } = fixture;
		const { eq } = orm;
		const { getReviewPeriod } = await import("@/server/reviewActions");
		const [stored] = await db
			.select()
			.from(schema.reviewPeriods)
			.where(eq(schema.reviewPeriods.portfolioId, id));
		const review = await getReviewPeriod({
			data: {
				portfolioId: id,
				kind: ReviewKind.Daily,
				start: stored.periodStart,
			},
		} as never);
		expect(review.period?.status).toBe(ReviewStatus.Complete);
		expect(review.sources.trades.length).toBeGreaterThan(1);
		expect(reviewChanges(review).total).toBe(0);
		const rows = await db
			.select()
			.from(schema.trades)
			.where(eq(schema.trades.portfolioId, id));
		const waiting = rows.filter(
			({ status, reviewedAt }) => status === TradeStatus.Closed && !reviewedAt,
		);
		expect(waiting.length).toBeGreaterThanOrEqual(2);
		expect(
			rows.every(
				({ entryDate, exitDate }) => (exitDate ?? entryDate) <= new Date(),
			),
		).toBe(true);
		const { loadTradeCandles } = await import("@/broker/trade-candles");
		expect(await loadTradeCandles(session.userId, rows[0].id)).toMatchObject({
			fix: null,
		});
	});
});
