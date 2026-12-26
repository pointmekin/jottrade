import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ReviewKind, ReviewStatus } from "@/lib/review";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { checkTarget } from "../../scripts/db/target";

// `npm run verify` sets VERIFY_DATABASE_URL to a disposable, seeded database.
const verifyUrl = process.env.VERIFY_DATABASE_URL;

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({ requireUserId: async () => session.userId }));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

const ME = "catch-up-me";
const OTHER = "catch-up-other";
type NewTrade = typeof import("@/db/schema").trades.$inferInsert;

describe.skipIf(!verifyUrl)("catch up on the seeded database", () => {
	let actions: typeof import("@/server/catchUpActions");
	let reviews: typeof import("@/server/tradeReviewActions");
	let db: typeof import("@/db").db;
	let schema: typeof import("@/db/schema");
	let mine: number;
	let theirs: number;

	const add = async (
		symbol: string,
		entry: string,
		value?: Partial<NewTrade>,
	) => {
		const [{ id }] = await db
			.insert(schema.trades)
			.values({
				userId: ME,
				portfolioId: mine,
				symbol,
				side: TradeSide.Long,
				status: TradeStatus.Closed,
				entryDate: new Date(entry),
				exitDate: new Date(Date.parse(entry) + 60_000),
				entryPrice: "100",
				exitPrice: "110",
				quantity: "1",
				netPnl: "10",
				...value,
			})
			.returning({ id: schema.trades.id });
		return id;
	};
	const round = (later: number[] = [], portfolioId = mine) =>
		actions.getCatchUpRound({
			data: { portfolioId, later, timeZone: "Asia/Bangkok" },
		});
	const symbols = async (later?: number[]) =>
		(await round(later)).cards.map(({ symbol }) => symbol);
	const review = async (id: number) => {
		const card = await actions.getCatchUpCard({
			data: { portfolioId: mine, id },
		});
		if (!card) throw new Error("No card.");
		return reviews.saveTradeReviewAnnotation({
			data: {
				portfolioId: mine,
				id,
				expectedRevision: card.annotationRevision,
				notes: card.notes ?? "",
				review: "COMPLETE",
				expectedFingerprint: card.fingerprint,
			},
		});
	};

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
		actions = await import("@/server/catchUpActions");
		reviews = await import("@/server/tradeReviewActions");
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
				{ userId: ME, name: "Mine", reviewTimezone: "UTC" },
				{ userId: OTHER, name: "Theirs" },
			])
			.returning({ id: schema.portfolios.id });
		[mine, theirs] = accounts.map(({ id }) => id);
		session.userId = ME;
	});

	afterAll(async () => {
		if (!db) return;
		await db
			.delete(schema.reviewPeriods)
			.where(eq(schema.reviewPeriods.userId, ME));
		for (const id of [ME, OTHER])
			await db.delete(schema.user).where(eq(schema.user.id, id));
	});

	it("runs the newest day first, and a day as it happened, on the review clock", async () => {
		await add("OLD", "2026-01-05T10:00:00Z");
		// 23:30 UTC is the next day in Bangkok, but the review clock is UTC.
		await add("LATE", "2026-01-06T23:30:00Z");
		await add("EARLY", "2026-01-06T09:00:00Z");
		await add("OPEN", "2026-01-06T09:00:00Z", {
			status: TradeStatus.Open,
			exitDate: null,
		});
		await add("THEIRS", "2026-01-06T09:00:00Z", {
			userId: OTHER,
			portfolioId: theirs,
		});
		expect(await symbols()).toEqual(["EARLY", "LATE", "OLD"]);
		expect((await round()).cards[1].day).toBe("2026-01-06");
	});

	it("shows on its entries the same trades as the round, also with one for later", async () => {
		const next = async (later: number[]) =>
			(
				await actions.getCatchUpNext({
					data: { portfolioId: mine, later, timeZone: "Asia/Bangkok" },
				})
			).map(({ id }) => id);
		const ids = async (later: number[]) =>
			(await round(later)).cards.map(({ id }) => id);
		const [first] = await ids([]);
		expect(await next([])).toEqual(await ids([]));
		expect(await next([first])).toEqual(await ids([first]));
		await expect(
			actions.getCatchUpNext({
				data: { portfolioId: theirs, later: [], timeZone: "UTC" },
			}),
		).rejects.toThrow();
	});

	it("puts a trade for later behind the new ones", async () => {
		const { cards } = await round();
		expect(await symbols([cards[0].id])).toEqual(["LATE", "OLD", "EARLY"]);
	});

	it("says which past day only needs its review, and what is left", async () => {
		const { cards, lastId } = await round();
		const [early, late, old] = cards;
		const end = (later: number[] = []) =>
			actions.getCatchUpEnd({
				data: {
					portfolioId: mine,
					later,
					timeZone: "UTC",
					lastId,
					days: ["2026-01-06"],
				},
			});
		await review(early.id);
		expect(await end()).toEqual({ waiting: 2, arrived: 0, readyDay: null });
		await review(late.id);
		expect(await end([old.id])).toEqual({
			waiting: 0,
			arrived: 0,
			readyDay: "2026-01-06",
		});
		await add("NEW", "2026-01-07T09:00:00Z");
		expect(await end()).toMatchObject({ waiting: 2, arrived: 1 });

		await db.insert(schema.reviewPeriods).values({
			userId: ME,
			portfolioId: mine,
			kind: ReviewKind.Daily,
			status: ReviewStatus.Complete,
			periodStart: "2026-01-06",
			periodEndExclusive: "2026-01-07",
			timezoneSnapshot: "UTC",
			weekStartsOnSnapshot: 1,
			currencySnapshot: "USD",
		});
		expect((await end()).readyDay).toBeNull();
	});

	it("brings back a reviewed trade when its execution changes", async () => {
		const id = await add("CHANGED", "2026-01-08T09:00:00Z");
		await review(id);
		expect(await symbols()).not.toContain("CHANGED");
		await db
			.update(schema.trades)
			.set({ exitPrice: "120", editRevision: 99 })
			.where(eq(schema.trades.id, id));
		const { cards } = await round();
		expect(cards[0]).toMatchObject({ symbol: "CHANGED", isChanged: true });
		expect(cards.at(-1)).toMatchObject({ isChanged: false });
	});

	it("gives ten trades at a time and counts the others", async () => {
		for (let index = 0; index < 11; index++)
			await add(`MANY${index}`, "2026-01-09T09:00:00Z");
		const { cards, moreCount } = await round();
		expect(cards).toHaveLength(10);
		expect(moreCount).toBe(4);
	});

	it("refuses the account and the trade of another user", async () => {
		await expect(round([], theirs)).rejects.toThrow();
		const { cards } = await round();
		session.userId = OTHER;
		const card = actions.getCatchUpCard({
			data: { portfolioId: theirs, id: cards[0].id },
		});
		await expect(card).resolves.toBeNull();
		session.userId = ME;
	});
});
