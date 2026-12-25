import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { nextDayKey } from "@/lib/date";
import { ExecutionKind } from "@/lib/position";
import { EMPTY_REVIEW_FIELDS, ReviewKind, ReviewStatus } from "@/lib/review";
import { RiskRuleKind } from "@/lib/risk-rule-evaluation";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { type DayClock, tradingDay } from "@/lib/trading-day";
import { checkTarget } from "../../scripts/db/target";

// Runs in `npm run verify` on the seeded database, as user-isolation.integration.test.ts.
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
const BANGKOK = "Asia/Bangkok";
const MIDNIGHT: DayClock = { timeZone: BANGKOK, dayEndsAt: 0 };
const FIVE: DayClock = { timeZone: BANGKOK, dayEndsAt: 5 };
const TUESDAY = "2026-03-10";
const WEDNESDAY = "2026-03-11";
const FAR = "2100-01-01T00:00:00.000Z";
// In Bangkok: Tuesday 10:00, Wednesday 01:00, Wednesday 10:00.
const TRADES = [
	{ at: "2026-03-10T03:00:00Z", netPnl: "10" },
	{ at: "2026-03-10T18:00:00Z", netPnl: "-100" },
	{ at: "2026-03-11T03:00:00Z", netPnl: "20" },
];

describe.skipIf(!verifyUrl)("a change of the end of the trading day", () => {
	let db: typeof import("@/db").db;
	let schema: typeof import("@/db/schema");
	let orm: typeof import("drizzle-orm");
	let preferences: typeof import("@/server/reviewPreferenceActions");
	let rules: typeof import("@/server/riskRuleActions");
	let reviews: typeof import("@/server/reviewActions");
	let calendar: typeof import("@/server/calendarActions");
	let analytics: typeof import("@/server/getAnalytics");
	let home: typeof import("@/server/homeActions");
	let portfolioId = 0;
	let nightId = 0;

	beforeAll(async () => {
		const target = checkTarget({ ...process.env, DATABASE_URL: verifyUrl });
		if (!target.ok || !target.database.startsWith("jottrade_test_"))
			throw new Error("This test needs a disposable jottrade_test_* database.");
		if (process.env.DATABASE_URL !== verifyUrl)
			throw new Error("DATABASE_URL must equal VERIFY_DATABASE_URL.");
		({ db } = await import("@/db"));
		schema = await import("@/db/schema");
		orm = await import("drizzle-orm");
		preferences = await import("@/server/reviewPreferenceActions");
		rules = await import("@/server/riskRuleActions");
		reviews = await import("@/server/reviewActions");
		calendar = await import("@/server/calendarActions");
		analytics = await import("@/server/getAnalytics");
		home = await import("@/server/homeActions");
	});

	beforeEach(async () => {
		session.userId = ALICE;
		[{ id: portfolioId }] = await db
			.insert(schema.portfolios)
			.values({
				userId: ALICE,
				name: "Day change fixture",
				reviewTimezone: BANGKOK,
			})
			.returning({ id: schema.portfolios.id });
		const saved = await db
			.insert(schema.trades)
			.values(
				TRADES.map(({ at, netPnl }) => ({
					userId: ALICE,
					portfolioId,
					symbol: "XAUUSD",
					side: TradeSide.Long,
					status: TradeStatus.Closed,
					entryDate: new Date(at),
					exitDate: new Date(at),
					netPnl,
				})),
			)
			.returning({ id: schema.trades.id });
		nightId = saved[1].id;
	});

	afterEach(async () => {
		// The links of a review hold its trades, so the reviews go first.
		await db
			.delete(schema.reviewPeriods)
			.where(orm.eq(schema.reviewPeriods.portfolioId, portfolioId));
		await db
			.delete(schema.portfolios)
			.where(orm.eq(schema.portfolios.id, portfolioId));
		session.userId = "";
	});

	const setDay = ({ timeZone, dayEndsAt }: DayClock) =>
		preferences.updateReviewPreferences({
			data: { portfolioId, timezone: timeZone, weekStartsOn: 1, dayEndsAt },
		});
	const addRules = () =>
		db.insert(schema.riskRuleVersions).values({
			userId: ALICE,
			portfolioId,
			version: 1,
			rules: { v: 1, maxTradesPerDay: 1 },
			timezone: BANGKOK,
			effectiveFrom: new Date("2026-01-01T00:00:00Z"),
		});
	const versions = () =>
		db
			.select()
			.from(schema.riskRuleVersions)
			.where(orm.eq(schema.riskRuleVersions.portfolioId, portfolioId))
			.orderBy(schema.riskRuleVersions.version);
	const compliance = () =>
		rules.getRuleCompliance({ data: { portfolioId, timeZone: "UTC" } });
	const open = (start: string, kind: ReviewKind = ReviewKind.Daily) =>
		reviews.getReviewPeriod({ data: { portfolioId, kind, start } });
	const write = (
		start: string,
		input: {
			text?: string;
			promise?: string;
			revision?: number;
			complete?: boolean;
			day?: DayClock;
		} = {},
	) =>
		reviews.saveReviewPeriod({
			data: {
				portfolioId,
				kind: ReviewKind.Daily,
				start,
				expectedRevision: input.revision ?? 0,
				fields: {
					...EMPTY_REVIEW_FIELDS,
					lesson: input.text ?? "",
					nextAction: input.promise ?? "",
				},
				complete: input.complete ?? false,
				day: input.day,
			},
		});
	const list = (to = "2026-03-31") =>
		reviews.getReviewList({
			data: { portfolioId, kind: ReviewKind.Daily, to },
		});
	const ids = (review: Awaited<ReturnType<typeof open>>) =>
		review.sources.trades.map(({ id }) => id);

	it("makes the next version of the rules, and leaves the old one and its checks", async () => {
		await addRules();
		const [before] = await versions();
		const oldChecks = await compliance();
		expect(oldChecks?.violations).toMatchObject([
			{ kind: RiskRuleKind.DailyTradeCount, dayKey: WEDNESDAY, version: 1 },
		]);

		expect(await setDay(FIVE)).toMatchObject({ dayEndsAt: 5, rulesVersion: 2 });
		const [old, next, ...more] = await versions();
		expect(more).toEqual([]);
		expect(old).toEqual(before);
		expect(next).toMatchObject({
			version: 2,
			rules: before.rules,
			timezone: BANGKOK,
			dayEndsAt: 5,
		});
		expect(await compliance()).toEqual(oldChecks);
	});

	it("makes no version when nothing changed, without rules, or for a time zone alone", async () => {
		expect(await setDay(FIVE)).toMatchObject({ rulesVersion: null });
		expect(await versions()).toEqual([]);

		await setDay(MIDNIGHT);
		await addRules();
		expect(await setDay(MIDNIGHT)).toMatchObject({ rulesVersion: null });
		expect(
			await setDay({ timeZone: "Europe/London", dayEndsAt: 0 }),
		).toMatchObject({ rulesVersion: null });
		expect(await versions()).toHaveLength(1);
		await setDay(FIVE);
		expect(await setDay(FIVE)).toMatchObject({ rulesVersion: null });
		expect(await versions()).toHaveLength(2);
	});

	it("saves the setting and the version together or not at all", async () => {
		await addRules();
		const { sql } = orm;
		await db.execute(
			sql`create function refuse_version() returns trigger language plpgsql as $$ begin raise exception 'refused'; end $$`,
		);
		await db.execute(
			sql`create trigger refuse_version before insert on risk_rule_versions for each row when (new.portfolio_id = ${sql.raw(String(portfolioId))}) execute function refuse_version()`,
		);
		try {
			await expect(setDay(FIVE)).rejects.toThrow();
		} finally {
			await db.execute(sql`drop trigger refuse_version on risk_rule_versions`);
			await db.execute(sql`drop function refuse_version()`);
		}
		expect(
			await preferences.getReviewPreferences({ data: { portfolioId } }),
		).toMatchObject({ dayEndsAt: 0 });
		expect(await versions()).toHaveLength(1);
	});

	it("keeps the hour when an older page saves without it, and refuses a wrong hour", async () => {
		await setDay(FIVE);
		await preferences.updateReviewPreferences({
			data: { portfolioId, timezone: BANGKOK, weekStartsOn: 0 },
		});
		expect(
			await preferences.getReviewPreferences({ data: { portfolioId } }),
		).toEqual({ timezone: BANGKOK, weekStartsOn: 0, dayEndsAt: 5 });
		expect(
			await preferences.updateReviewPreferences({
				data: { portfolioId, weekStartsOn: 1 },
			}),
		).toMatchObject({ timezone: BANGKOK, weekStartsOn: 1, dayEndsAt: 5 });
		for (const dayEndsAt of [-1, 24, 5.5])
			await expect(
				(async () => setDay({ timeZone: BANGKOK, dayEndsAt }))(),
			).rejects.toThrow();
	});

	it("shows and changes the setting only for the owner", async () => {
		session.userId = BOB;
		await expect(setDay(FIVE)).rejects.toThrow("Account not found.");
		await expect(
			preferences.getReviewPreferences({ data: { portfolioId } }),
		).rejects.toThrow("Account not found.");
		await expect(
			preferences.getDayChangePreview({
				data: { portfolioId, account: FIVE, from: MIDNIGHT, to: FIVE },
			}),
		).rejects.toThrow("Account not found.");
		session.userId = ALICE;
	});

	it("keeps the sum of all days equal to the total, and moves money only between days", async () => {
		const read = async (clock: DayClock) => {
			const [{ days }, { stats }] = await Promise.all([
				calendar.getDailyResults({ data: { portfolioId, ...clock, to: FAR } }),
				analytics.getAnalytics({ data: { portfolioId, ...clock } }),
			]);
			const results = Object.values(days).map((day) => day.netPnl ?? 0);
			return {
				days,
				total: stats.totalPnL,
				sum: results.reduce((a, b) => a + b, 0),
			};
		};
		const before = await read(MIDNIGHT);
		await setDay(FIVE);
		const after = await read(FIVE);
		expect(before.sum).toBe(-70);
		expect([before.total, after.sum, after.total]).toEqual([-70, -70, -70]);
		expect(before.days[TUESDAY].netPnl).toBe(10);
		expect(after.days[TUESDAY].netPnl).toBe(-90);
	});

	it("moves a draft to the new day, keeps its text and says where the other trades are", async () => {
		await write(WEDNESDAY, { text: "Slow down." });
		expect(ids(await open(WEDNESDAY))).toContain(nightId);
		await setDay(FIVE);

		const draft = await open(WEDNESDAY);
		expect(draft.fields.lesson).toBe("Slow down.");
		expect(draft.window).toMatchObject({
			timezoneSnapshot: BANGKOK,
			dayEndsAtSnapshot: 5,
		});
		expect(draft.period).toMatchObject({ dayEndsAtSnapshot: 0 });
		expect(draft.accountDay).toEqual(FIVE);
		expect(ids(draft)).not.toContain(nightId);
		expect(draft.movedDays).toEqual([{ day: TUESDAY, trades: 1 }]);

		// Another edit keeps the explanation; the finished review has the new day.
		await write(WEDNESDAY, { text: "Slower.", revision: 1 });
		expect((await open(WEDNESDAY)).period).toMatchObject({
			dayEndsAtSnapshot: 0,
		});
		await write(WEDNESDAY, {
			text: "Slower.",
			revision: 2,
			complete: true,
			day: FIVE,
		});
		const done = await open(WEDNESDAY);
		expect(done.period).toMatchObject({
			status: ReviewStatus.Complete,
			dayEndsAtSnapshot: 5,
		});
		expect(done.period?.resultSnapshot?.tradePnl).toBe("20");
	});

	const addPosition = async (
		fills: [string, ExecutionKind, string, string | null][],
	) => {
		const [position] = await db
			.insert(schema.trades)
			.values({
				userId: ALICE,
				portfolioId,
				symbol: "PARTIAL",
				side: TradeSide.Long,
				status: TradeStatus.Closed,
				entryDate: new Date(fills[0][0]),
				exitDate: new Date(fills[fills.length - 1][0]),
				quantity: "2",
				netPnl: "30",
				executionCount: fills.length,
			})
			.returning({ id: schema.trades.id });
		await db.insert(schema.tradeExecutions).values(
			fills.map(([at, kind, quantity, realizedPnl], sequence) => ({
				userId: ALICE,
				portfolioId,
				tradeId: position.id,
				kind,
				executedAt: new Date(at),
				quantity,
				realizedPnl,
				price: "1",
				sequence,
			})),
		);
		return position.id;
	};

	it("names the day of the exit that moved, for a position with partial exits", async () => {
		// In Bangkok: Monday 10:00, Wednesday 01:00, Friday 10:00.
		const position = await addPosition([
			["2026-03-09T03:00:00Z", ExecutionKind.Entry, "2", null],
			["2026-03-10T18:00:00Z", ExecutionKind.Exit, "1", "10"],
			["2026-03-13T03:00:00Z", ExecutionKind.Exit, "1", "20"],
		]);
		await write(WEDNESDAY, { text: "Partial." });
		expect(ids(await open(WEDNESDAY))).toContain(position);
		await setDay(FIVE);
		const draft = await open(WEDNESDAY);
		expect(ids(draft)).not.toContain(position);
		expect(draft.movedDays).toEqual([{ day: TUESDAY, trades: 2 }]);
	});

	it("names the day of an exit that came with the day between two changes", async () => {
		await write(WEDNESDAY, { text: "Two changes." });
		// In Bangkok: Monday 10:00, Thursday 02:00, Friday 20:00.
		const position = await addPosition([
			["2026-03-09T03:00:00Z", ExecutionKind.Entry, "2", null],
			["2026-03-11T19:00:00Z", ExecutionKind.Exit, "1", "10"],
			["2026-03-13T13:00:00Z", ExecutionKind.Exit, "1", "20"],
		]);
		await setDay(FIVE);
		const between = await open(WEDNESDAY);
		expect(ids(between)).toContain(position);
		await write(WEDNESDAY, {
			text: "Two changes.",
			revision: between.revision,
		});
		await setDay({ timeZone: BANGKOK, dayEndsAt: 17 });
		const draft = await open(WEDNESDAY);
		expect(ids(draft)).not.toContain(position);
		expect(draft.movedDays).toContainEqual({ day: "2026-03-12", trades: 1 });
	});

	it("does not finish a review with other trades than the page showed", async () => {
		await write(WEDNESDAY, { text: "Slow down." });
		await setDay(FIVE);
		await expect(
			write(WEDNESDAY, { revision: 1, complete: true, day: MIDNIGHT }),
		).rejects.toThrow("changed elsewhere");
		expect((await open(WEDNESDAY)).fields.lesson).toBe("Slow down.");
	});

	it("does not change a finished review, also after it is opened again", async () => {
		await write(WEDNESDAY, { text: "Done.", complete: true });
		const before = await open(WEDNESDAY);
		await setDay(FIVE);

		const after = await open(WEDNESDAY);
		expect(after.period).toEqual(before.period);
		expect(after.window).toEqual(before.window);
		expect(ids(after)).toEqual(ids(before));
		expect(after.movedDays).toEqual([]);
		const resultOf = async () =>
			(await list()).find(({ start }) => start === WEDNESDAY)?.netPnl;
		expect(await resultOf()).toBe(-80);

		await reviews.reopenReviewPeriod({
			data: {
				portfolioId,
				id: before.period?.id as number,
				expectedRevision: 1,
			},
		});
		const reopened = await open(WEDNESDAY);
		expect(reopened.window).toEqual(before.window);
		expect(ids(reopened)).toEqual(ids(before));
		expect(await resultOf()).toBe(-80);
	});

	it("keeps a draft in the list when its day did not start yet", async () => {
		const today = tradingDay(new Date(), MIDNIGHT);
		await write(today, { text: "Early." });
		// The account moves to a zone where that date starts later, or is over already.
		const later = nextDayKey(today);
		await write(later, { text: "Tomorrow." });
		await setDay(FIVE);
		const now = tradingDay(new Date(), FIVE);
		const starts = (await list(now)).map(({ start }) => start);
		expect(starts).toContain(today);
		expect(starts).toContain(later);
	});

	it("keeps the promise and its answer", async () => {
		await write(TUESDAY, { promise: "Wait for the close.", complete: true });
		const promiseReviewId = (await open(TUESDAY)).period?.id as number;
		const focus = () => home.getReviewFocus({ data: { portfolioId } });
		const answer = (kept: boolean | null) =>
			reviews.answerReviewPromise({
				data: { portfolioId, promiseReviewId, kept },
			});
		await answer(true);
		const today = tradingDay(new Date(), MIDNIGHT);
		expect((await open(today)).commitmentKept).toBe(true);

		await setDay(FIVE);
		expect((await open(today)).commitmentKept).toBe(true);
		expect((await open(today)).promise).toMatchObject({
			reviewId: promiseReviewId,
		});
		expect(await focus()).toMatchObject({
			reviewId: promiseReviewId,
			text: "Wait for the close.",
		});
		await answer(false);
		expect(await focus()).toMatchObject({ kept: false });
		expect((await open(tradingDay(new Date(), FIVE))).commitmentKept).toBe(
			false,
		);
	});

	it("counts the change before it is saved, and saves nothing", async () => {
		await addRules();
		await write(TUESDAY, { complete: true });
		await write(WEDNESDAY, { text: "Draft." });
		const preview = await preferences.getDayChangePreview({
			data: { portfolioId, account: FIVE, from: MIDNIGHT, to: FIVE },
		});
		expect(preview).toEqual({
			trades: 3,
			movedTrades: 1,
			drafts: 1,
			finishedReviews: 1,
			rulesVersion: 2,
		});
		expect(await versions()).toHaveLength(1);
		expect((await setDay(FIVE)).rulesVersion).toBe(preview.rulesVersion);
	});
});
