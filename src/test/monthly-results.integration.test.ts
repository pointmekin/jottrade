import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { monthDays, totalOfDays } from "@/lib/calendar-days";
import { nextDayKey } from "@/lib/date";
import type { MonthResult } from "@/lib/monthly-results";
import { ExecutionKind } from "@/lib/position";
import { TradeSide } from "@/lib/trade";
import {
	type DayClock,
	screenClock,
	tradingDayBounds,
	tradingDayStart,
	UTC_DAY,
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
const BOB = "seed-bob";
const ACCOUNT = 1;
const SYMBOL = "GBPUSD";
const OPEN_SYMBOL = "AUDUSD";
const GROUP = { currency: "USD", ids: [1, 2] };
const CLOCKS: DayClock[] = [
	UTC_DAY,
	{ timeZone: "Asia/Bangkok", dayEndsAt: 0 },
	{ timeZone: "Asia/Bangkok", dayEndsAt: 5 },
	{ timeZone: "America/New_York", dayEndsAt: 17 },
];
const YEARS = [2024, 2025, 2026];

describe.skipIf(!verifyUrl)("the result of each month", () => {
	let insights: typeof import("@/server/getInsights");
	let calendar: typeof import("@/server/calendarActions");
	let reads: typeof import("@/server/getTrades");
	let db: typeof import("@/db").db;
	let schema: typeof import("@/db/schema");
	let orm: typeof import("drizzle-orm");
	const created: number[] = [];

	beforeAll(async () => {
		const target = checkTarget({ ...process.env, DATABASE_URL: verifyUrl });
		if (!target.ok || !target.database.startsWith("jottrade_test_"))
			throw new Error("This test needs a disposable jottrade_test_* database.");
		if (process.env.DATABASE_URL !== verifyUrl)
			throw new Error("DATABASE_URL must equal VERIFY_DATABASE_URL.");
		({ db } = await import("@/db"));
		schema = await import("@/db/schema");
		orm = await import("drizzle-orm");
		insights = await import("@/server/getInsights");
		calendar = await import("@/server/calendarActions");
		reads = await import("@/server/getTrades");
		const { createTrade } = await import("@/server/tradeActions");
		const { addExecution } = await import("@/server/positionActions");

		async function addPosition(
			symbol: string,
			entryDate: string,
			exits: [executedAt: string, quantity: string, price: string][],
		) {
			const { id } = await createTrade({
				data: {
					portfolioId: ACCOUNT,
					symbol,
					side: TradeSide.Long,
					entryDate,
					entryPrice: "1.3000",
					quantity: "1",
				},
			});
			created.push(id);
			for (const [executedAt, quantity, price] of exits) {
				const [row] = await db
					.select({ editRevision: schema.trades.editRevision })
					.from(schema.trades)
					.where(orm.eq(schema.trades.id, id));
				await addExecution({
					data: {
						tradeId: id,
						expectedRevision: row.editRevision,
						kind: ExecutionKind.Exit,
						executedAt,
						quantity,
						price,
					},
				});
			}
		}
		session.userId = ALICE;
		// A partial exit in August, and the close near the end of September: 1 October in Bangkok.
		await addPosition(SYMBOL, "2026-08-03T08:00:00.000Z", [
			["2026-08-05T10:00:00.000Z", "0.4", "1.3050"],
			["2026-09-30T20:30:00.000Z", "0.6", "1.2980"],
		]);
		// A partial exit in March, beside closed trades. The position stays open.
		await addPosition(OPEN_SYMBOL, "2026-03-03T08:00:00.000Z", [
			["2026-03-05T10:00:00.000Z", "0.4", "1.3050"],
		]);
	});

	// The browser suite runs next on the same database and reads this account.
	afterAll(async () => {
		session.userId = "";
		if (created.length)
			await db
				.delete(schema.trades)
				.where(orm.inArray(schema.trades.id, created));
	});

	const monthsOf = async (
		scope: Parameters<typeof insights.getPerformanceInsights>[0]["data"],
	) => (await insights.getPerformanceInsights({ data: scope })).months;

	it.each(
		CLOCKS.flatMap((clock) =>
			[undefined, "AAPL"].map((symbol) => ({ clock, symbol })),
		),
	)(
		"equals Calendar and Trades in $clock.timeZone with a day end at $clock.dayEndsAt, symbol $symbol",
		async ({ clock, symbol }) => {
			session.userId = ALICE;
			const scope = { portfolioId: ACCOUNT, ...clock, symbol };
			const months = await monthsOf({
				...scope,
				// The period does not cut a month.
				dateFrom: "2026-02-10T00:00:00.000Z",
				dateTo: "2026-02-20T00:00:00.000Z",
			});
			const found = new Map(months.map((month) => [month.month, month]));
			expect(found.size).toBeGreaterThan(1);
			await Promise.all(
				YEARS.flatMap((year) =>
					Array.from({ length: 12 }, async (_, index) => {
						const days = monthDays(year, index + 1);
						const end = nextDayKey(days[days.length - 1]);
						const key = days[0].slice(0, 7);
						const own = found.get(key);
						const [data, list] = await Promise.all([
							calendar.getCalendarData({
								data: {
									...scope,
									year,
									month: index + 1,
									from: tradingDayStart(days[0], clock).toISOString(),
									to: tradingDayStart(end, clock).toISOString(),
								},
							}),
							reads.getTrades({
								data: { ...scope, ...tradingDayBounds(days[0], end, clock) },
							}),
						]);
						const { netPnl, resultDays } = totalOfDays(data, days);
						expect(own !== undefined, key).toBe(resultDays > 0);
						expect(own?.amount ?? 0, key).toBeCloseTo(netPnl, 2);
						expect(own?.closedTrades ?? 0, key).toBe(list.closedSummary.count);
						// Trades counts a position once, in the month of its last exit.
						if (!own?.differsFromTrades)
							expect(netPnl, key).toBeCloseTo(list.closedSummary.netPnl, 2);
					}),
				),
			);
		},
	);

	it("puts the exits of one position in two months by the trading day", async () => {
		session.userId = ALICE;
		const read = async (clock: DayClock) =>
			(await monthsOf({ portfolioId: ACCOUNT, ...clock, symbol: SYMBOL })).map(
				({ month, amount, closedTrades }: MonthResult) => [
					month,
					amount,
					closedTrades,
				],
			);
		expect(await read(UTC_DAY)).toEqual([
			["2026-08", 200, 0],
			["2026-09", -120, 1],
		]);
		expect(await read({ timeZone: "Asia/Bangkok", dayEndsAt: 0 })).toEqual([
			["2026-08", 200, 0],
			["2026-10", -120, 1],
		]);
	});

	it("says that Trades leaves out the exit of a position that is still open", async () => {
		session.userId = ALICE;
		const scope = { portfolioId: ACCOUNT, timeZone: "UTC" };
		const march = (await monthsOf(scope)).find(
			({ month }) => month === "2026-03",
		);
		const { closedSummary } = await reads.getTrades({
			data: {
				...scope,
				...tradingDayBounds("2026-03-01", "2026-04-01", UTC_DAY),
			},
		});
		expect(march?.closedTrades).toBe(closedSummary.count);
		expect(march?.differsFromTrades).toBe(true);
		expect(march?.amount).toBeCloseTo(closedSummary.netPnl + 200, 2);
	});

	it("starts a month with the balance of the account, and a withdrawal is not a result", async () => {
		session.userId = ALICE;
		const { getAnalytics } = await import("@/server/getAnalytics");
		const months = await monthsOf({ portfolioId: ACCOUNT, timeZone: "UTC" });
		const at = (key: string) => months.find(({ month }) => month === key);
		const { stats } = await getAnalytics({
			data: {
				portfolioId: ACCOUNT,
				timeZone: "UTC",
				dateFrom: "2026-02-01T00:00:00.000Z",
				dateTo: "2026-02-28T23:59:59.999Z",
			},
		});
		const february = at("2026-02");
		expect(february).toMatchObject({
			startBalance: stats.openingBalance,
			netDeposits: -1500,
		});
		expect(february?.percent).toBeCloseTo(
			((february?.amount ?? 0) / stats.openingBalance) * 100,
			10,
		);
		expect(at("2026-01")).toMatchObject({
			percent: null,
			noPercent: "started-in-month",
		});
	});

	it("adds the accounts of one currency, each on its own trading day", async () => {
		session.userId = ALICE;
		const accounts = await db
			.select()
			.from(schema.portfolios)
			.where(orm.inArray(schema.portfolios.id, GROUP.ids));
		const device = { timeZone: "UTC", dayEndsAt: 0 };
		const each = await Promise.all(
			accounts.map((account) =>
				monthsOf({ portfolioId: account.id, ...screenClock(account, device) }),
			),
		);
		const sums = new Map<string, number>();
		for (const { month, amount } of each.flat())
			sums.set(month, (sums.get(month) ?? 0) + (amount ?? 0));
		// Account 3 is in euro. The group leaves it out.
		const all = await monthsOf({
			portfolioId: { ...GROUP, ids: [...GROUP.ids, 3] },
			...device,
		});
		expect(all.map(({ month }) => month)).toEqual([...sums.keys()].sort());
		for (const { month, amount } of all)
			expect(amount ?? 0, month).toBeCloseTo(sums.get(month) ?? 0, 2);
	});

	it("starts a week on the day that the account chose", async () => {
		session.userId = ALICE;
		const weeksOf = async (portfolioId: number) =>
			(
				await insights.getPerformanceInsights({
					data: { portfolioId, timeZone: "UTC" },
				})
			).overTime.week.map(({ from }) =>
				new Date(`${from}T00:00:00Z`).getUTCDay(),
			);
		expect(new Set(await weeksOf(ACCOUNT))).toEqual(new Set([1]));
		expect(new Set(await weeksOf(3))).toEqual(new Set([0]));
	});

	it("gives another user nothing", async () => {
		session.userId = BOB;
		expect(await monthsOf({ portfolioId: ACCOUNT, timeZone: "UTC" })).toEqual(
			[],
		);
		expect(await monthsOf({ portfolioId: GROUP, timeZone: "UTC" })).toEqual([]);
	});
});
