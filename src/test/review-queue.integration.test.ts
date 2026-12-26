import { and, asc, eq, sql } from "drizzle-orm";
import type { PgUpdateSetSource } from "drizzle-orm/pg-core";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
	EMPTY_REVIEW_FIELDS,
	REVIEW_QUEUE_PAGE_SIZE,
	ReviewKind,
} from "@/lib/review";
import { currentExecutionFingerprint } from "@/lib/review-execution-fingerprint";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { BulkTradeAction } from "@/lib/trade-tag";
import { checkTarget } from "../../scripts/db/target";

// `npm run verify` sets VERIFY_DATABASE_URL to a disposable, seeded database.
const verifyUrl = process.env.VERIFY_DATABASE_URL;

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({ requireUserId: async () => session.userId }));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

const ME = "queue-me";
const OTHER = "queue-other";

type Schema = typeof import("@/db/schema");
type NewTrade = Schema["trades"]["$inferInsert"];

// Values that the database and JavaScript can write in different ways.
const SNAPSHOT = {
	version: 1,
	symbol: 'He said "1.50" \\ / é ไทย \u2028 \u007f \b\f\n\r\t\u0001 😀',
	side: "LONG",
	entryDate: "2026-01-02T03:04:05.000Z",
	entryPrice: "007.500",
	quantity: "-0.00",
	stopPrice: null,
	targetPrice: ".5",
	contractSize: "100000",
	quoteCurrency: "",
	quoteToAccountRate: "1.",
	conversionSource: "1e5",
	balanceAccount: "-00.10",
	estimatedCostsIncluded: false,
	riskBasis: { nested: [1.5] },
	unavailableReason: ["1.0"],
	notInTheFingerprint: "1.0",
};
const EDGE_TRADES: Partial<NewTrade>[] = [
	{},
	{ symbol: "0700", fees: "0.00", netPnl: "-0.10", quantity: "1000" },
	{ symbol: '1.50"', entryPrice: "1.23456789012345678900", exitPrice: "10" },
	{ symbol: "1.50\n", side: TradeSide.Short, fees: null, netPnl: "NaN" },
	{ status: TradeStatus.Closed, exitDate: null },
	{ status: TradeStatus.Open, exitDate: null, netPnl: null },
	{ status: TradeStatus.Pending, exitDate: null },
	{ status: null },
	{ entryDate: new Date("1969-12-31T23:59:59.999Z") },
	{ exitDate: new Date("2026-03-08T07:30:00.120Z") },
	{
		initialRiskSnapshot: SNAPSHOT as never,
		pnlCalculationSnapshot: { ...SNAPSHOT, exitDate: null } as never,
		initialStopPrice: "1.10",
		initialRiskAmount: "100.00",
		initialRiskPercent: "0.50",
		managementStopPrice: "0",
		exitQuoteToAccountRate: "0.000100",
	},
	{ initialRiskSnapshot: {} as never },
];

describe.skipIf(!verifyUrl)("review queue on the seeded database", () => {
	let actions: typeof import("@/server/reviewQueueActions");
	let fingerprintSql: typeof import("@/db/review-fingerprint-sql").executionFingerprintSql;
	let db: typeof import("@/db").db;
	let schema: Schema;
	let writeTradeAnnotation: typeof import("@/db/review-annotations").writeTradeAnnotation;
	let bulkEditTrades: typeof import("@/db/trade-bulk-edit").bulkEditTrades;
	let mine: number;
	let paged: number;
	let empty: number;
	let revisions: number;
	let finished: number;
	let theirs: number;

	const insert = (portfolioId: number, values: Partial<NewTrade>[]) =>
		db
			.insert(schema.trades)
			.values(
				values.map((value, index) => ({
					userId: ME,
					portfolioId,
					symbol: "EURUSD",
					side: TradeSide.Long,
					status: TradeStatus.Closed,
					entryDate: new Date(Date.UTC(2026, 0, 1, 10)),
					exitDate: new Date(Date.UTC(2026, 0, 2, 10, index % 7)),
					entryPrice: "1.10",
					netPnl: "12.50",
					...value,
				})),
			)
			.returning();
	const edit = (id: number, set: PgUpdateSetSource<Schema["trades"]>) =>
		db
			.update(schema.trades)
			.set({
				editRevision: sql`${schema.trades.editRevision} + 1`,
				...set,
			})
			.where(eq(schema.trades.id, id));
	const count = (portfolioId: number) =>
		actions.getReviewQueueCount({ data: { portfolioId } });
	const queue = (portfolioId: number, openTrades = false, page = 1) =>
		actions.getReviewQueue({ data: { portfolioId, openTrades, page } });

	beforeAll(async () => {
		const target = checkTarget({ ...process.env, DATABASE_URL: verifyUrl });
		if (
			!target.ok ||
			!target.database.startsWith("jottrade_test_") ||
			process.env.DATABASE_URL !== verifyUrl
		)
			throw new Error(
				"These tests need a disposable jottrade_test_* database.",
			);
		({ db } = await import("@/db"));
		schema = await import("@/db/schema");
		actions = await import("@/server/reviewQueueActions");
		({ writeTradeAnnotation } = await import("@/db/review-annotations"));
		({ bulkEditTrades } = await import("@/db/trade-bulk-edit"));
		({ executionFingerprintSql: fingerprintSql } = await import(
			"@/db/review-fingerprint-sql"
		));
		await db.insert(schema.user).values(
			[ME, OTHER].map((id) => ({
				id,
				name: id,
				email: `${id}@jottrade.test`,
			})),
		);
		const accounts = await db
			.insert(schema.portfolios)
			.values([
				{ userId: ME, name: "Edges" },
				{ userId: ME, name: "Paged" },
				{ userId: ME, name: "Empty" },
				{ userId: ME, name: "Revisions" },
				{ userId: ME, name: "Finished", reviewTimezone: "UTC" },
				{ userId: OTHER, name: "Theirs" },
			])
			.returning({ id: schema.portfolios.id });
		[mine, paged, empty, revisions, finished, theirs] = accounts.map(
			({ id }) => id,
		);
		await insert(mine, EDGE_TRADES);
		await insert(
			paged,
			Array.from({ length: REVIEW_QUEUE_PAGE_SIZE + 3 }, () => ({})),
		);
		session.userId = ME;
	});

	afterAll(async () => {
		if (!db) return;
		// A trade that a review holds cannot be deleted.
		await db
			.delete(schema.reviewPeriods)
			.where(eq(schema.reviewPeriods.userId, ME));
		await db.delete(schema.user).where(eq(schema.user.id, ME));
		await db.delete(schema.user).where(eq(schema.user.id, OTHER));
	});

	it("computes the fingerprint that the app stores", async () => {
		const { trades } = schema;
		const rows = await db
			.select({ trade: trades, inDatabase: fingerprintSql })
			.from(trades)
			.where(eq(trades.portfolioId, mine))
			.orderBy(asc(trades.id));
		expect(rows).toHaveLength(EDGE_TRADES.length);
		for (const { trade, inDatabase } of rows)
			expect(inDatabase, `${trade.id} ${trade.symbol}`).toBe(
				await currentExecutionFingerprint(trade),
			);
	});

	it("counts a trade until its review, and again after its execution changes", async () => {
		const { trades } = schema;
		const closed = await db
			.select()
			.from(trades)
			.where(
				and(
					eq(trades.portfolioId, mine),
					eq(trades.status, TradeStatus.Closed),
				),
			)
			.orderBy(asc(trades.id));
		expect(await count(mine)).toBe(closed.length);
		expect((await queue(mine, true)).total).toBe(
			EDGE_TRADES.length - closed.length,
		);

		const [first, ...others] = closed;
		await writeTradeAnnotation(ME, {
			portfolioId: mine,
			id: first.id,
			expectedRevision: 0,
			notes: "Done",
			review: "COMPLETE",
			expectedFingerprint: await currentExecutionFingerprint(first),
		});
		expect(await count(mine)).toBe(others.length);
		await bulkEditTrades(ME, {
			portfolioIds: [mine],
			tradeIds: others.map(({ id }) => id),
			change: { action: BulkTradeAction.MarkReviewed },
		});
		expect(await count(mine)).toBe(0);
		expect(await queue(mine)).toEqual({ total: 0, trades: [] });

		await edit(first.id, { notes: "A note is not the execution." });
		await edit(first.id, { netPnl: "12.5" });
		expect(await count(mine)).toBe(0);
		await edit(first.id, { netPnl: "12.51" });
		expect(await count(mine)).toBe(1);
		const stale = await queue(mine);
		expect(stale.total).toBe(1);
		expect(stale.trades[0]).toMatchObject({
			id: first.id,
			symbol: first.symbol,
			realizedAt: first.exitDate,
			reviewedAt: expect.any(Date),
		});
		await edit(first.id, { netPnl: "12.50" });
		expect(await count(mine)).toBe(0);

		// Reviews that the code before `reviewed_edit_revision` saved.
		await db
			.update(trades)
			.set({ reviewedEditRevision: null })
			.where(eq(trades.portfolioId, mine));
		expect(await count(mine)).toBe(0);
		await db
			.update(trades)
			.set({ netPnl: "99" })
			.where(eq(trades.id, first.id));
		expect(await count(mine)).toBe(1);
	});

	it("reviews the closed trades of a day when its review is finished", async () => {
		const { trades } = schema;
		const { readReview } = await import("@/db/reviews");
		const { reopenReview, saveReview } = await import("@/db/review-writes");
		const at = (day: number) => new Date(Date.UTC(2026, 1, day, 10));
		const [closed, stillOpen, nextDay, theirDay] = [
			...(await insert(finished, [
				{ entryDate: at(2), exitDate: at(3) },
				{ entryDate: at(3), exitDate: null, status: TradeStatus.Open },
				{ entryDate: at(3), exitDate: at(4) },
			])),
			...(await insert(empty, [{ entryDate: at(3), exitDate: at(3) }])),
		];
		const scope = {
			portfolioId: finished,
			kind: ReviewKind.Daily,
			start: "2026-02-03",
		};
		const save = async (complete: boolean) => {
			const review = await readReview(ME, scope);
			return saveReview(ME, {
				...scope,
				expectedRevision: review.revision,
				fields: EMPTY_REVIEW_FIELDS,
				complete,
			});
		};
		const stateOf = async (id: number) => {
			const [row] = await db.select().from(trades).where(eq(trades.id, id));
			return row;
		};
		await save(false);
		expect(await count(finished)).toBe(2);

		await save(true);
		expect(await count(finished)).toBe(1);
		const reviewed = await stateOf(closed.id);
		expect(reviewed.reviewedAt).toBeInstanceOf(Date);
		expect(reviewed.reviewedExecutionFingerprint).toBe(
			await currentExecutionFingerprint(closed),
		);
		for (const { id } of [stillOpen, nextDay, theirDay])
			expect((await stateOf(id)).reviewedAt).toBeNull();

		// The trade did not change, so a second finish does not write it.
		const { period } = await readReview(ME, scope);
		await reopenReview(
			ME,
			finished,
			period?.id as number,
			period?.revision as number,
		);
		await save(true);
		expect((await stateOf(closed.id)).editRevision).toBe(reviewed.editRevision);

		// The review of a week does not show the trades, so it does not review them.
		const week = { ...scope, kind: ReviewKind.Weekly, start: "2026-02-02" };
		await saveReview(ME, {
			...week,
			expectedRevision: 0,
			fields: EMPTY_REVIEW_FIELDS,
			complete: true,
		});
		expect(await count(finished)).toBe(1);
		await db.delete(trades).where(eq(trades.id, theirDay.id));
	});

	it("does not compute a fingerprint for a trade that nobody wrote after its review", async () => {
		const [trade] = await insert(revisions, [
			{
				reviewedAt: new Date(),
				reviewedExecutionFingerprint: "not a fingerprint",
				editRevision: 4,
				reviewedEditRevision: 4,
			},
		]);
		expect(await count(revisions)).toBe(0);
		await edit(trade.id, {});
		expect(await count(revisions)).toBe(1);
	});

	it("pages by the close time, and keeps the total after the last page", async () => {
		const total = REVIEW_QUEUE_PAGE_SIZE + 3;
		const pages = [
			await queue(paged),
			await queue(paged, false, 2),
			await queue(paged, false, 3),
		];
		expect(pages.map((page) => page.total)).toEqual([total, total, total]);
		expect(pages.map((page) => page.trades.length)).toEqual([
			REVIEW_QUEUE_PAGE_SIZE,
			3,
			0,
		]);
		const listed = pages.flatMap((page) => page.trades);
		const inOrder = [...listed].sort(
			(a, b) => a.realizedAt.getTime() - b.realizedAt.getTime() || a.id - b.id,
		);
		expect(listed).toEqual(inOrder);
		expect(new Set(listed.map(({ id }) => id)).size).toBe(total);
	});

	it("is empty with no trades, skips legs, and refuses the account of another user", async () => {
		expect(await count(empty)).toBe(0);
		const [position] = await insert(empty, [{}]);
		await insert(empty, [{ groupedIntoId: position.id }]);
		expect(await count(empty)).toBe(1);
		expect((await queue(empty)).trades.map(({ id }) => id)).toEqual([
			position.id,
		]);
		await expect(count(theirs)).rejects.toThrow("Account not found.");
		await expect(queue(theirs)).rejects.toThrow("Account not found.");
	});

	it("adds the accounts of a group, and leaves out the account of another user", async () => {
		const sum = (await count(mine)) + (await count(paged));
		expect(sum).toBeGreaterThan(await count(paged));
		const inGroup = (currency: string) =>
			actions.getReviewQueueCount({
				data: { portfolioId: { currency, ids: [mine, paged, theirs] } },
			});
		expect(await inGroup("USD")).toBe(sum);
		expect(await inGroup("EUR")).toBe(0);
	});

	it("reads one number for the badge and one page for the list, never the trades", async () => {
		const { getClient } = await import("@/db");
		const client = (await getClient()) as unknown as {
			query: (
				text: string,
				...rest: unknown[]
			) => PromiseLike<{
				rows: unknown[];
			}>;
		};
		const real = client.query;
		const reads: { rows: number; text: string }[] = [];
		client.query = (text, ...rest) => {
			const request = real(text, ...rest);
			return Object.assign(Object.create(request), {
				// biome-ignore lint/suspicious/noThenProperty: Neon requests are lazy thenables, so the spy must be one too.
				then: (resolve: never, reject: never) =>
					request
						.then((result) => {
							reads.push({ rows: result.rows.length, text });
							return result;
						})
						.then(resolve, reject),
			});
		};
		try {
			await count(paged);
			await queue(paged);
		} finally {
			client.query = real;
		}
		// Each call checks the owner, then sends one query.
		expect(reads.map(({ rows }) => rows)).toEqual([
			1,
			1,
			1,
			REVIEW_QUEUE_PAGE_SIZE,
		]);
		for (const { text } of reads) {
			const selected = text.slice(0, text.indexOf(" from "));
			expect(selected).not.toMatch(/snapshot|notes/);
		}
	});
});
