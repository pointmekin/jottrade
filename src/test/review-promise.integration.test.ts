import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { nextDayKey, previousDayKey, toDayKey } from "@/lib/date";
import { EMPTY_REVIEW_FIELDS, ReviewKind, ReviewStatus } from "@/lib/review";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { checkTarget } from "../../scripts/db/target";

// Runs in `npm run verify` on the seeded database, as review-next-action.integration.test.ts.
const verifyUrl = process.env.VERIFY_DATABASE_URL;

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({
	requireUserId: async () => {
		if (!session.userId) throw new Error("Unauthorized");
		return session.userId;
	},
}));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

const ALICE = "seed-alice";
const BOB = "seed-bob";
const PROMISE = "Wait for the candle to close.";

describe.skipIf(!verifyUrl)("the answer to the last promise", () => {
	let reviews: typeof import("@/server/reviewActions");
	let home: typeof import("@/server/homeActions");
	let db: typeof import("@/db").db;
	let schema: typeof import("@/db/schema");
	let orm: typeof import("drizzle-orm");
	let portfolioId = 0;
	let promiseReviewId = 0;
	const today = toDayKey(new Date(), "UTC");
	const yesterday = previousDayKey(today);

	const review = (start: string, kind: ReviewKind = ReviewKind.Daily) =>
		reviews.getReviewPeriod({ data: { portfolioId, kind, start } });
	const save = (
		start: string,
		fields: Partial<typeof EMPTY_REVIEW_FIELDS>,
		expectedRevision: number,
		complete = false,
	) =>
		reviews.saveReviewPeriod({
			data: {
				portfolioId,
				kind: ReviewKind.Daily,
				start,
				expectedRevision,
				fields: { ...EMPTY_REVIEW_FIELDS, ...fields },
				complete,
			},
		});
	const focus = () => home.getReviewFocus({ data: { portfolioId } });
	const answer = (kept: boolean | null, start?: string) =>
		reviews.answerReviewPromise({
			data: {
				portfolioId,
				promiseReviewId,
				kept,
				review: start ? { kind: ReviewKind.Daily, start } : undefined,
			},
		});

	beforeAll(async () => {
		const target = checkTarget({ ...process.env, DATABASE_URL: verifyUrl });
		if (!target.ok || !target.database.startsWith("jottrade_test_"))
			throw new Error("This test needs a disposable jottrade_test_* database.");
		if (process.env.DATABASE_URL !== verifyUrl)
			throw new Error("DATABASE_URL must equal VERIFY_DATABASE_URL.");
		({ db } = await import("@/db"));
		schema = await import("@/db/schema");
		orm = await import("drizzle-orm");
		reviews = await import("@/server/reviewActions");
		home = await import("@/server/homeActions");
		session.userId = ALICE;
		const [account] = await db
			.insert(schema.portfolios)
			.values({
				userId: ALICE,
				name: "Promise fixture",
				reviewTimezone: "UTC",
				reviewWeekStartsOn: 1,
			})
			.returning({ id: schema.portfolios.id });
		portfolioId = account.id;
		await db.insert(schema.trades).values({
			userId: ALICE,
			portfolioId,
			symbol: "EURUSD",
			side: TradeSide.Long,
			status: TradeStatus.Closed,
			entryDate: new Date(`${yesterday}T09:00:00Z`),
			exitDate: new Date(`${yesterday}T10:00:00Z`),
			entryPrice: "1.1",
			exitPrice: "1.2",
			quantity: "1",
			netPnl: "25.50",
		});
		await save(yesterday, { nextAction: PROMISE }, 0, true);
		promiseReviewId = (await review(yesterday)).period?.id ?? 0;
	});

	afterAll(async () => {
		session.userId = "";
		if (!db || !portfolioId) return;
		// The links of a review hold its trades, so the reviews go first.
		await db
			.delete(schema.reviewPeriods)
			.where(orm.eq(schema.reviewPeriods.portfolioId, portfolioId));
		await db
			.delete(schema.portfolios)
			.where(orm.eq(schema.portfolios.id, portfolioId));
	});

	it("shows the promise of the last finished day, with no answer and no review yet", async () => {
		const found = await review(today);
		expect(found.promise).toMatchObject({
			reviewId: promiseReviewId,
			text: PROMISE,
			periodStart: yesterday,
		});
		expect(found).toMatchObject({ commitmentKept: null, revision: 0 });
		expect(found.period).toBeUndefined();
		expect(await focus()).toEqual({
			reviewId: promiseReviewId,
			text: PROMISE,
			kept: null,
			isComplete: false,
		});
	});

	it("does not let another user answer or read the list", async () => {
		session.userId = BOB;
		await expect(answer(true)).rejects.toThrow("Account not found.");
		await expect(focus()).rejects.toThrow("Account not found.");
		await expect(
			reviews.getReviewList({
				data: { portfolioId, kind: ReviewKind.Daily, to: today },
			}),
		).rejects.toThrow("Account not found.");
		session.userId = ALICE;
	});

	it("creates the review of today as a draft at revision 0, and Undo clears the answer", async () => {
		expect(await answer(true)).toEqual({
			kind: ReviewKind.Daily,
			start: today,
			kept: true,
		});
		const kept = await review(today);
		expect(kept).toMatchObject({ commitmentKept: true, revision: 0 });
		expect(kept.period?.status).toBe(ReviewStatus.Draft);
		expect((await focus())?.kept).toBe(true);
		await answer(null, today);
		expect((await review(today)).commitmentKept).toBeNull();
		expect((await focus())?.kept).toBeNull();
	});

	it("does not conflict with text that was typed before the answer", async () => {
		await answer(false, today);
		const saved = await save(today, { intent: "Two trades at most." }, 0);
		await answer(true, today);
		await save(
			today,
			{ intent: "Two trades at most.", notes: "Calm." },
			saved.revision,
		);
		const found = await review(today);
		expect(found.commitmentKept).toBe(true);
		expect(found.fields).toMatchObject({
			intent: "Two trades at most.",
			notes: "Calm.",
		});
	});

	it("keeps the answered promise when the trader rewrites the old review", async () => {
		const old = await review(yesterday);
		await reviews.reopenReviewPeriod({
			data: {
				portfolioId,
				id: promiseReviewId,
				expectedRevision: old.revision,
			},
		});
		const { revision } = await review(yesterday);
		await save(yesterday, { nextAction: "Another promise." }, revision, true);
		expect((await review(today)).promise?.text).toBe(PROMISE);
	});

	it("refuses a finished review and a promise that is not the last one", async () => {
		await expect(
			reviews.answerReviewPromise({
				data: { portfolioId, promiseReviewId: 999_999_999, kept: true },
			}),
		).rejects.toThrow("The last promise changed.");
		const { revision, fields } = await review(today);
		await save(today, fields, revision, true);
		await expect(answer(false, today)).rejects.toThrow(
			"This review is finished.",
		);
		expect((await review(today)).commitmentKept).toBe(true);
		expect(await focus()).toMatchObject({ kept: true, isComplete: true });
	});

	it("lists the days with their result, and a dot when a review is due", async () => {
		await db
			.update(schema.reviewPeriods)
			.set({ status: ReviewStatus.Draft })
			.where(orm.eq(schema.reviewPeriods.id, promiseReviewId));
		const rows = await reviews.getReviewList({
			data: {
				portfolioId,
				kind: ReviewKind.Daily,
				from: yesterday,
				to: today,
			},
		});
		expect(rows).toEqual([
			{
				start: today,
				endExclusive: nextDayKey(today),
				netPnl: null,
				isDue: false,
			},
			{
				start: yesterday,
				endExclusive: today,
				netPnl: 25.5,
				isDue: true,
			},
		]);
	});

	it("counts a promise of a week once, with the answer of the later review, and apart from the days", async () => {
		const week = (start: string) => review(start, ReviewKind.Weekly);
		const finishWeek = async (start: string, nextAction: string) => {
			await reviews.saveReviewPeriod({
				data: {
					portfolioId,
					kind: ReviewKind.Weekly,
					start,
					expectedRevision: 0,
					fields: { ...EMPTY_REVIEW_FIELDS, nextAction },
					complete: true,
				},
			});
			return (await week(start)).period?.id ?? 0;
		};
		const answerIn = (
			kind: ReviewKind,
			start: string,
			reviewId: number,
			kept: boolean | null,
		) =>
			reviews.answerReviewPromise({
				data: {
					portfolioId,
					promiseReviewId: reviewId,
					kept,
					review: { kind, start },
				},
			});
		const first = await finishWeek("2026-03-02", "Trade less.");
		// A Monday and its week look back on the same promise.
		await answerIn(ReviewKind.Daily, "2026-03-09", first, true);
		await answerIn(ReviewKind.Weekly, "2026-03-09", first, false);
		const monday = (await review("2026-03-09")).promiseHistory;
		expect(monday.current).toMatchObject({
			reviewId: first,
			kind: ReviewKind.Weekly,
			kept: false,
		});
		expect(monday.isOtherAnswerLater).toBe(true);
		await answerIn(ReviewKind.Weekly, "2026-03-09", first, null);
		expect(
			(await review("2026-03-09")).promiseHistory.current?.kept,
		).toBeNull();
		expect((await week("2026-03-09")).promiseHistory.current?.kept).toBe(true);

		await save("2026-03-10", { nextAction: "trade less. " }, 0, true);
		const later = (await review("2026-03-11")).promiseHistory;
		expect(later.current?.kind).toBe(ReviewKind.Daily);
		expect(later.earlier).toEqual([]);
		expect(later.promisedBefore).toEqual(["trade less."]);
	});

	it("puts the answer in the full archive", async () => {
		const { exportArchive } = await import("@/server/exportActions");
		const { json } = await exportArchive();
		expect(json).toContain('"commitmentKept":true');
	});
});
