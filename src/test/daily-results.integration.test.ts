import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AccountEntryKind } from "@/lib/account-entry";
import {
	type DailyResults,
	monthColumns,
	monthDays,
	monthWeeks,
	totalOfDays,
} from "@/lib/calendar-days";
import { nextDayKey } from "@/lib/date";
import { ExecutionKind } from "@/lib/position";
import { TradeSide, TradeStatus } from "@/lib/trade";
import {
	type DayClock,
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

// Seed facts from scripts/db/seed-accounts.ts.
const ALICE = "seed-alice";
const BOB = "seed-bob";
const ERIN = "seed-erin";
const ALICE_ACCOUNT = 1;
const BOB_ACCOUNT = 4;
const ERIN_ACCOUNT = 6;
const SYMBOL = "GBPUSD";
const CLOCKS: DayClock[] = [
	UTC_DAY,
	{ timeZone: "Asia/Bangkok", dayEndsAt: 0 },
	{ timeZone: "America/New_York", dayEndsAt: 0 },
	{ timeZone: "Asia/Bangkok", dayEndsAt: 5 },
	{ timeZone: "America/New_York", dayEndsAt: 17 },
];
const PERIODS = [
	["2026-01-01", "2026-01-31"],
	["2026-01-15", "2026-02-20"],
	["2026-08-01", "2026-08-05"],
	["2026-08-04", "2026-08-31"],
	["2020-01-01", "2026-12-31"],
];

describe.skipIf(!verifyUrl)("daily results on the seeded database", () => {
	let calendar: typeof import("@/server/calendarActions");
	let analytics: typeof import("@/server/getAnalytics");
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
		calendar = await import("@/server/calendarActions");
		analytics = await import("@/server/getAnalytics");
		reads = await import("@/server/getTrades");
		const { createTrade } = await import("@/server/tradeActions");
		const { addExecution } = await import("@/server/positionActions");

		// Two exits on 3 and 5 August: a partial exit, then the close.
		session.userId = ALICE;
		const { id } = await createTrade({
			data: {
				portfolioId: ALICE_ACCOUNT,
				symbol: SYMBOL,
				side: TradeSide.Long,
				entryDate: "2026-08-03T08:00:00.000Z",
				entryPrice: "1.3000",
				quantity: "1",
			},
		});
		created.push(id);
		for (const [executedAt, quantity, price] of [
			["2026-08-03T20:30:00.000Z", "0.4", "1.3050"],
			["2026-08-05T10:00:00.000Z", "0.6", "1.2980"],
		]) {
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
	});

	// The browser suite runs next on the same database and reads this account.
	afterAll(async () => {
		session.userId = "";
		if (created.length)
			await db
				.delete(schema.trades)
				.where(orm.inArray(schema.trades.id, created));
	});

	const read = (clock = UTC_DAY, from?: string, to = "2026-12-31") =>
		calendar.getDailyResults({
			data: {
				portfolioId: ALICE_ACCOUNT,
				...clock,
				from: from && tradingDayStart(from, clock).toISOString(),
				to: tradingDayStart(nextDayKey(to), clock).toISOString(),
			},
		});
	const sum = (days: DailyResults) => ({
		trades: Object.values(days).reduce((all, day) => all + day.tradeCount, 0),
		netPnl: Object.values(days).reduce(
			(all, day) => all + (day.netPnl ?? 0),
			0,
		),
	});

	it("puts each exit of a position on its own day and counts the trade once", async () => {
		session.userId = ALICE;
		const { days } = await calendar.getDailyResults({
			data: {
				portfolioId: ALICE_ACCOUNT,
				symbol: SYMBOL,
				timeZone: "UTC",
				from: "2026-08-01T00:00:00.000Z",
				to: "2026-09-01T00:00:00.000Z",
			},
		});
		expect(days).toEqual({
			"2026-08-03": { tradeCount: 0, netPnl: 200 },
			"2026-08-05": { tradeCount: 1, netPnl: -120 },
		});
	});

	it.each(
		CLOCKS.flatMap((zone) => PERIODS.map(([from, to]) => ({ zone, from, to }))),
	)(
		"in $zone.timeZone with a day end at $zone.dayEndsAt, $from to $to, the bars equal Net P&L and the trade count",
		async ({ zone, from, to }) => {
			session.userId = ALICE;
			const scope = {
				portfolioId: ALICE_ACCOUNT,
				...zone,
				dateFrom: tradingDayStart(from, zone).toISOString(),
				dateTo: new Date(
					tradingDayStart(nextDayKey(to), zone).getTime() - 1,
				).toISOString(),
			};
			const [{ days }, { stats }, list, flows] = await Promise.all([
				read(zone, from, to),
				analytics.getAnalytics({ data: scope }),
				reads.getTrades({ data: scope }),
				db
					.select()
					.from(schema.cashFlows)
					.where(orm.eq(schema.cashFlows.portfolioId, ALICE_ACCOUNT)),
			]);
			// Broker adjustments are in Net P&L of an unfiltered scope. They are not trades, so the calendar and the strip leave them out.
			const adjustments = flows
				.filter(
					(flow) =>
						flow.kind === AccountEntryKind.Adjustment &&
						flow.occurredAt >= new Date(scope.dateFrom) &&
						flow.occurredAt <= new Date(scope.dateTo),
				)
				.reduce((all, flow) => all + Number(flow.amount), 0);

			const bars = sum(days);
			expect(bars.netPnl + adjustments).toBeCloseTo(stats.totalPnL, 2);
			// The list also shows the trades that were open before the range.
			expect(bars.trades).toBe(
				list.total - list.open.earlier - list.pending.earlier,
			);
		},
	);

	it("follows a trade filter, with the Net P&L of that filter", async () => {
		session.userId = ALICE;
		const scope = {
			portfolioId: ALICE_ACCOUNT,
			timeZone: "UTC",
			symbol: "AAPL",
		};
		const [{ days }, { stats }] = await Promise.all([
			calendar.getDailyResults({
				data: { ...scope, to: "2027-01-01T00:00:00.000Z" },
			}),
			analytics.getAnalytics({ data: scope }),
		]);
		expect(stats.totalTrades).toBeGreaterThan(0);
		expect(sum(days).netPnl).toBeCloseTo(stats.totalPnL, 2);
		expect(sum(days)).not.toEqual(sum((await read()).days));
	});

	it("gives the same days as the calendar months", async () => {
		session.userId = ALICE;
		const { days } = await read(UTC_DAY, "2026-01-01", "2026-12-31");
		const months = await Promise.all(
			Array.from({ length: 12 }, (_, index) =>
				calendar.getCalendarData({
					data: {
						portfolioId: ALICE_ACCOUNT,
						timeZone: "UTC",
						year: 2026,
						month: index + 1,
						from: new Date(Date.UTC(2026, index, 1)).toISOString(),
						to: new Date(Date.UTC(2026, index + 1, 1)).toISOString(),
					},
				}),
			),
		);
		const byDay = Object.assign({}, ...months);
		expect(Object.keys(days).sort()).toEqual(Object.keys(byDay).sort());
		for (const [day, { tradeCount, netPnl }] of Object.entries(days)) {
			expect(tradeCount).toBe(byDay[day].tradeCount);
			expect(netPnl ?? 0).toBeCloseTo(byDay[day].netPnl, 6);
		}
	});

	const monthOf = (month: number, clock: DayClock, symbol?: string) => ({
		portfolioId: ALICE_ACCOUNT,
		...clock,
		symbol,
		year: 2026,
		month,
		from: tradingDayStart(monthDays(2026, month)[0], clock).toISOString(),
		to: tradingDayStart(
			nextDayKey(monthDays(2026, month).at(-1) as string),
			clock,
		).toISOString(),
	});

	// August has the position with exits on two days, which Trades counts once.
	it.each(
		CLOCKS.flatMap((zone) =>
			[1, 2, 3].flatMap((month) =>
				[undefined, "AAPL"].map((symbol) => ({ zone, month, symbol })),
			),
		),
	)(
		"in $zone.timeZone with a day end at $zone.dayEndsAt, month $month, symbol $symbol: each day, week and month equals Trades",
		async ({ zone, month, symbol }) => {
			session.userId = ALICE;
			const data = await calendar.getCalendarData({
				data: monthOf(month, zone, symbol),
			});
			const days = monthDays(2026, month);
			const weeks = monthWeeks(2026, month, 1, monthColumns(1, true));
			const groups = [
				...days.map((day) => [day]),
				...weeks.map((week) => week.days),
				days,
			];
			const active = groups.filter((group) => group.some((day) => data[day]));
			expect(active.length).toBeGreaterThan(2);
			for (const group of active) {
				const list = await reads.getTrades({
					data: {
						portfolioId: ALICE_ACCOUNT,
						...zone,
						symbol,
						...tradingDayBounds(
							group[0],
							nextDayKey(group.at(-1) as string),
							zone,
						),
					},
				});
				const label = `${group[0]} to ${group.at(-1)}`;
				expect(totalOfDays(data, group).netPnl, label).toBeCloseTo(
					list.closedSummary.netPnl,
					2,
				);
				expect(
					group.reduce((sum, day) => sum + (data[day]?.tradeCount ?? 0), 0),
					label,
				).toBe(list.total - list.open.earlier - list.pending.earlier);
			}
		},
	);

	it("reads the notes for the calendar", async () => {
		session.userId = ALICE;
		const data = await calendar.getCalendarData({ data: monthOf(3, UTC_DAY) });
		expect(data["2026-03-02"].trades[0].notes).toBe(
			"Breakeven: zero P&L, zero fees.",
		);
	});

	it("knows if an account has a weekend trade in the time zone", async () => {
		const weekend = (portfolioId: number, timeZone: string) =>
			calendar.getHasWeekendTrades({ data: { portfolioId, timeZone } });
		session.userId = BOB;
		expect(await weekend(BOB_ACCOUNT, "UTC")).toBe(false);
		const [trade] = await db
			.insert(schema.trades)
			.values({
				userId: BOB,
				portfolioId: BOB_ACCOUNT,
				symbol: "WEEKEND",
				side: TradeSide.Long,
				status: TradeStatus.Closed,
				// Friday evening in New York, Saturday morning in Bangkok.
				entryDate: new Date("2026-05-15T18:00:00Z"),
				exitDate: new Date("2026-05-15T20:00:00Z"),
				netPnl: "5",
			})
			.returning({ id: schema.trades.id });
		created.push(trade.id);
		expect(await weekend(BOB_ACCOUNT, "America/New_York")).toBe(false);
		expect(await weekend(BOB_ACCOUNT, "Asia/Bangkok")).toBe(true);
		session.userId = ALICE;
		expect(await weekend(BOB_ACCOUNT, "Asia/Bangkok")).toBe(false);
	});

	it("puts broken rules on their day, and follows a filter", async () => {
		session.userId = ALICE;
		const [version] = await db
			.insert(schema.riskRuleVersions)
			.values({
				userId: ALICE,
				portfolioId: ALICE_ACCOUNT,
				version: 1000,
				rules: { v: 1, dailyLoss: { unit: "amount", value: "100" } },
				timezone: "UTC",
				effectiveFrom: new Date("2026-08-01T00:00:00Z"),
			})
			.returning({ id: schema.riskRuleVersions.id });
		try {
			const read = (symbol?: string) =>
				calendar.getCalendarRuleBreaks({ data: monthOf(8, UTC_DAY, symbol) });
			const breaks = [
				{
					kind: "daily_loss",
					limit: 100,
					actual: 120,
					version: 1000,
					dayKey: "2026-08-05",
					tradeId: null,
					portfolioId: ALICE_ACCOUNT,
				},
			];
			expect(await read()).toEqual({ "2026-08-05": breaks });
			expect(await read(SYMBOL)).toEqual({ "2026-08-05": breaks });
			expect(await read("AAPL")).toEqual({});
			session.userId = BOB;
			await expect(read()).rejects.toThrow();
		} finally {
			await db
				.delete(schema.riskRuleVersions)
				.where(orm.eq(schema.riskRuleVersions.id, version.id));
		}
	});

	it("gives another user no day and no fact of the account", async () => {
		session.userId = ALICE;
		expect(Object.keys((await read()).days).length).toBeGreaterThan(5);

		session.userId = BOB;
		expect(await read()).toEqual({ days: {}, hasTrades: false });
		session.userId = "";
		await expect(read()).rejects.toThrow("Unauthorized");
	});

	it("tells an account with no trades from days with no trades", async () => {
		session.userId = ALICE;
		expect(await read(UTC_DAY, "2019-01-01", "2019-01-31")).toEqual({
			days: {},
			hasTrades: true,
		});
		session.userId = ERIN;
		expect(
			await calendar.getDailyResults({
				data: {
					portfolioId: ERIN_ACCOUNT,
					timeZone: "UTC",
					to: "2027-01-01T00:00:00.000Z",
				},
			}),
		).toEqual({ days: {}, hasTrades: false });
	});
});
