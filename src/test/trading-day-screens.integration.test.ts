import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { nextDayKey } from "@/lib/date";
import { HabitGroup } from "@/lib/insights";
import { ReviewKind } from "@/lib/review";
import { RiskRuleKind } from "@/lib/risk-rule-evaluation";
import { DailyLossUnit } from "@/lib/risk-rules";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { groupTrades } from "@/lib/trade-list";
import {
	type DayClock,
	tradingDay,
	tradingDayBounds,
	tradingWeekday,
} from "@/lib/trading-day";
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
const BANGKOK = "Asia/Bangkok";
// 01:00 on Wednesday 11 March 2026 in Bangkok, and 10:00 on both dates.
const NIGHT = new Date("2026-03-10T18:00:00Z");
const TUESDAY = "2026-03-10";
const WEDNESDAY = "2026-03-11";
const DAYTIME = [
	{ at: new Date("2026-03-10T03:00:00Z"), netPnl: "10" },
	{ at: new Date("2026-03-11T03:00:00Z"), netPnl: "20" },
];

describe.skipIf(!verifyUrl)("a trade at 01:00 on every screen", () => {
	let db: typeof import("@/db").db;
	let schema: typeof import("@/db/schema");
	let orm: typeof import("drizzle-orm");
	let daySql: typeof import("@/db/trading-day-sql");
	let calendar: typeof import("@/server/calendarActions");
	let trades: typeof import("@/server/getTrades");
	let home: typeof import("@/server/homeActions");
	let analytics: typeof import("@/server/getAnalytics");
	let advanced: typeof import("@/server/getAdvancedAnalytics");
	let insights: typeof import("@/server/getInsights");
	let rules: typeof import("@/server/riskRuleActions");
	let reviews: typeof import("@/server/reviewActions");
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
		daySql = await import("@/db/trading-day-sql");
		calendar = await import("@/server/calendarActions");
		trades = await import("@/server/getTrades");
		home = await import("@/server/homeActions");
		analytics = await import("@/server/getAnalytics");
		advanced = await import("@/server/getAdvancedAnalytics");
		insights = await import("@/server/getInsights");
		rules = await import("@/server/riskRuleActions");
		reviews = await import("@/server/reviewActions");
		session.userId = ALICE;
	});

	afterAll(() => {
		session.userId = "";
	});

	describe.each([
		{ dayEndsAt: 0, day: WEDNESDAY, other: TUESDAY },
		{ dayEndsAt: 5, day: TUESDAY, other: WEDNESDAY },
	])("with a day end at $dayEndsAt", ({ dayEndsAt, day, other }) => {
		const clock: DayClock = { timeZone: BANGKOK, dayEndsAt };
		const scope = () => ({ portfolioId, ...clock });
		const dayScope = (of: string) => ({
			...scope(),
			...tradingDayBounds(of, nextDayKey(of), clock),
		});
		const nightWith = day === TUESDAY ? 10 : 20;

		beforeAll(async () => {
			[{ id: portfolioId }] = await db
				.insert(schema.portfolios)
				.values({
					userId: ALICE,
					name: "Night fixture",
					reviewTimezone: BANGKOK,
					dayEndsAt,
				})
				.returning({ id: schema.portfolios.id });
			await db.insert(schema.riskRuleVersions).values({
				userId: ALICE,
				portfolioId,
				version: 1,
				rules: {
					v: 1,
					maxTradesPerDay: 1,
					dailyLoss: { unit: DailyLossUnit.Amount, value: "60" },
				},
				timezone: BANGKOK,
				dayEndsAt,
				effectiveFrom: new Date("2026-01-01T00:00:00Z"),
			});
			const rows = [...DAYTIME, { at: NIGHT, netPnl: "-100" }];
			const saved = await db
				.insert(schema.trades)
				.values(
					rows.map(({ at, netPnl }) => ({
						userId: ALICE,
						portfolioId,
						symbol: "XAUUSD",
						side: TradeSide.Long,
						status: TradeStatus.Closed,
						entryDate: at,
						exitDate: new Date(at.getTime() + 60_000),
						entryPrice: "1",
						exitPrice: "1",
						quantity: "1",
						netPnl,
					})),
				)
				.returning({ id: schema.trades.id });
			nightId = saved[2].id;
		});

		afterAll(async () => {
			await db
				.delete(schema.portfolios)
				.where(orm.eq(schema.portfolios.id, portfolioId));
		});

		it("Calendar and the period strip", async () => {
			const month = {
				from: tradingDayBounds("2026-03-01", "2026-03-02", clock).dateFrom,
				to: tradingDayBounds("2026-04-01", "2026-04-02", clock).dateFrom,
			};
			const [days, strip] = await Promise.all([
				calendar.getCalendarData({
					data: { ...scope(), year: 2026, month: 3, ...month },
				}),
				calendar.getDailyResults({ data: { ...scope(), ...month } }),
			]);
			expect(days[day].trades.map((trade) => trade.id)).toContain(nightId);
			expect(days[day].netPnl).toBe(nightWith - 100);
			expect(strip.days[day]).toEqual({
				tradeCount: 2,
				netPnl: nightWith - 100,
			});
			expect(strip.days[other].tradeCount).toBe(1);
		});

		it("Trades, with its headings, its days and its filters", async () => {
			const list = await trades.getTrades({ data: scope() });
			const group = groupTrades(list.trades as never, () => clock).find(
				({ trades }) => trades.some((trade) => trade.id === nightId),
			);
			expect(group?.key).toBe(day);
			expect(list.days[day]).toMatchObject({
				count: 2,
				netPnl: nightWith - 100,
			});

			const idsOf = async (filter: object) => {
				const { trades: rows } = await trades.getTrades({
					data: { ...scope(), ...filter },
				});
				return rows.map((row) => row.id);
			};
			const weekday = day === TUESDAY ? 2 : 3;
			expect(await idsOf(dayScope(day))).toContain(nightId);
			expect(await idsOf(dayScope(other))).not.toContain(nightId);
			expect(await idsOf({ weekday })).toContain(nightId);
			expect(await idsOf({ weekday: weekday === 2 ? 3 : 2 })).not.toContain(
				nightId,
			);
			// The hour stays the hour on the clock.
			expect(await idsOf({ entryHour: 1 })).toEqual([nightId]);
			const place =
				day === TUESDAY ? HabitGroup.DaySecond : HabitGroup.DayFirst;
			expect(await idsOf({ habits: [place] })).toContain(nightId);
		});

		it("Home, its result line and its latest trades", async () => {
			const [{ days }, { equityCurve }, today] = await Promise.all([
				home.getHomeTrades({ data: scope() }),
				analytics.getAnalytics({ data: scope() }),
				home.getHomeToday({ data: { portfolioId, timeZone: "UTC" } }),
			]);
			expect(days.map((item) => item.day)).toEqual([TUESDAY, WEDNESDAY]);
			const upTo = (key: string) =>
				equityCurve.find((point) => point.date === key)?.performance;
			expect(upTo(TUESDAY)).toBe(day === TUESDAY ? -90 : 10);
			expect(upTo(WEDNESDAY)).toBe(-70);
			expect(today).toMatchObject({ timezone: BANGKOK, dayEndsAt });
			expect(today.dayKey).toBe(tradingDay(new Date(), clock));
		});

		it("Insights, by weekday, by hour and by the order in the day", async () => {
			const [groups, performance, habits] = await Promise.all([
				advanced.getAdvancedAnalytics({ data: scope() }),
				insights.getPerformanceInsights({ data: scope() }),
				insights.getHabitInsights({ data: scope() }),
			]);
			const weekday = String(tradingWeekday(NIGHT, clock));
			expect(
				groups.byDayOfWeek.find((group) => group.key === weekday),
			).toMatchObject({ count: 2, totalPnl: nightWith - 100 });
			expect(performance.byEntryHour.map(({ key }) => key)).toEqual([
				"1",
				"10",
			]);
			expect(
				habits.dayOrder.find(({ key }) => key === HabitGroup.DaySecond)?.count,
			).toBe(1);
			expect(habits.trades.filter((trade) => trade.day === day)).toHaveLength(
				2,
			);
		});

		it("the daily rules, also in Calendar and Insights", async () => {
			const [compliance, insight, breaks] = await Promise.all([
				rules.getRuleCompliance({ data: scope() }),
				rules.getRuleInsights({ data: scope() }),
				calendar.getCalendarRuleBreaks({
					data: {
						...scope(),
						year: 2026,
						month: 3,
						from: "2026-02-28T17:00:00.000Z",
						to: "2026-03-31T17:00:00.000Z",
					},
				}),
			]);
			for (const result of [compliance, insight]) {
				expect(
					result?.violations
						.map(({ kind, dayKey }) => `${kind} ${dayKey}`)
						.sort(),
				).toEqual(
					[
						`${RiskRuleKind.DailyLoss} ${day}`,
						`${RiskRuleKind.DailyTradeCount} ${day}`,
					].sort(),
				);
				expect(result?.clocks).toEqual([clock]);
			}
			expect(Object.keys(breaks)).toEqual([day]);
		});

		it("Reviews, its list and its week", async () => {
			const open = (kind: ReviewKind, start: string) =>
				reviews.getReviewPeriod({ data: { portfolioId, kind, start } });
			const ids = (review: Awaited<ReturnType<typeof open>>) =>
				review.sources.trades.map(({ id }) => id);
			expect(ids(await open(ReviewKind.Daily, day))).toContain(nightId);
			expect(ids(await open(ReviewKind.Daily, other))).not.toContain(nightId);
			expect(ids(await open(ReviewKind.Weekly, "2026-03-09"))).toHaveLength(3);
			const list = await reviews.getReviewList({
				data: { portfolioId, kind: ReviewKind.Daily, to: "2026-03-31" },
			});
			expect(list.find(({ start }) => start === day)?.netPnl).toBe(
				nightWith - 100,
			);
		});
	});

	it("gives the same day, weekday and bounds in SQL and in TypeScript", async () => {
		// Each half hour around the four changes of the clock of 2026, and one plain week.
		const instants = [
			"2026-03-07T00:07:00Z",
			"2026-03-28T00:07:00Z",
			"2026-10-24T00:07:00Z",
			"2026-10-31T00:07:00Z",
			"2026-06-01T00:07:00Z",
		].flatMap((from) =>
			Array.from(
				{ length: 144 },
				(_, index) => new Date(Date.parse(from) + index * 1_800_000),
			),
		);
		const clocks = [
			"America/New_York",
			BANGKOK,
			"Europe/London",
			"Asia/Kolkata",
			"Australia/Lord_Howe",
		].flatMap((timeZone) =>
			[0, 1, 2, 3, 5, 12, 17, 23].map((dayEndsAt) => ({ timeZone, dayEndsAt })),
		);
		const { sql } = orm;
		const values = sql.join(
			instants.map(
				(at) => sql`(${at.toISOString()}::timestamptz at time zone 'UTC')`,
			),
			sql`, `,
		);
		for (const clock of clocks) {
			const { rows } = await db.execute<{ day: string; weekday: number }>(sql`
				select ${daySql.zonedDay(sql`v.at`, clock)} as day, (${daySql.zonedWeekday(sql`v.at`, clock)})::int as weekday
				from (values ${values}) v(at) order by v.at`);
			const sorted = [...instants].sort((a, b) => a.getTime() - b.getTime());
			expect(rows, JSON.stringify(clock)).toEqual(
				sorted.map((at) => ({
					day: tradingDay(at, clock),
					weekday: tradingWeekday(at, clock),
				})),
			);
		}
	});
});
