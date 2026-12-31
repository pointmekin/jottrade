import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
	dayOrderGroups,
	HabitGroup,
	sequenceGroups,
	sessionOf,
	TradingSession,
	waitGroups,
} from "@/lib/insights";
import { habitGroupSearch, toHabitGroups } from "@/lib/journal-search";
import { AddOutcome } from "@/lib/losing-add";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { UTC_DAY } from "@/lib/trading-day";
import { checkTarget } from "../../scripts/db/target";

// Runs in `npm run verify` on the seeded database, as session-insights.integration.test.ts.
const verifyUrl = process.env.VERIFY_DATABASE_URL;

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({ requireUserId: async () => session.userId }));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

const ALICE = "seed-alice";
const BOB = "seed-bob";
const MINUTE = 60_000;

/** The same numbers on each run. */
function randomFrom(seed: number) {
	let state = seed;
	return (below: number) => {
		state = (state * 48271) % 2147483647;
		return state % below;
	};
}

const byId = (a: number, b: number) => a - b;

describe.skipIf(!verifyUrl)("Insights on generated trades", () => {
	let scopes: typeof import("@/db/closed-scope");
	let loadLosingAdds: typeof import("@/db/losing-adds").loadLosingAdds;
	let loadLosingAdd: typeof import("@/db/losing-adds").loadLosingAdd;
	let insights: typeof import("@/server/getInsights");
	let db: typeof import("@/db").db;
	let schema: typeof import("@/db/schema");
	let orm: typeof import("drizzle-orm");
	let portfolioId = 0;

	const idsFor = async (filter: object, clock = UTC_DAY) => {
		const { closed } = await scopes.loadClosedScope(ALICE, {
			portfolioId,
			...clock,
			...filter,
		});
		return closed.map(({ id }) => id).sort(byId);
	};

	beforeAll(async () => {
		const target = checkTarget({ ...process.env, DATABASE_URL: verifyUrl });
		if (!target.ok || !target.database.startsWith("jottrade_test_"))
			throw new Error("This test needs a disposable jottrade_test_* database.");
		if (process.env.DATABASE_URL !== verifyUrl)
			throw new Error("DATABASE_URL must equal VERIFY_DATABASE_URL.");
		({ db } = await import("@/db"));
		schema = await import("@/db/schema");
		orm = await import("drizzle-orm");
		scopes = await import("@/db/closed-scope");
		({ loadLosingAdds, loadLosingAdd } = await import("@/db/losing-adds"));
		insights = await import("@/server/getInsights");
		session.userId = ALICE;
		const [account] = await db
			.insert(schema.portfolios)
			.values({ userId: ALICE, name: "Habit filter fixture" })
			.returning({ id: schema.portfolios.id });
		portfolioId = account.id;

		// Every fifth trade enters at the exit of the one before, and every seventh at its entry, for equal times.
		const random = randomFrom(133);
		const start = Date.UTC(2026, 2, 2);
		const statuses = [
			...Array<TradeStatus>(8).fill(TradeStatus.Closed),
			TradeStatus.Open,
			TradeStatus.Pending,
		];
		let last = { entry: start, exit: start };
		const rows = Array.from({ length: 240 }, (_, index) => {
			let entry = start + random(30 * 24 * 12) * 5 * MINUTE;
			if (index % 5 === 4) entry = last.exit;
			if (index % 7 === 6) entry = last.entry;
			last = { entry, exit: entry + random(36) * 5 * MINUTE };
			const status = statuses[random(statuses.length)];
			const isClosed = status === TradeStatus.Closed;
			return {
				userId: index % 40 === 0 ? BOB : ALICE,
				portfolioId,
				symbol: "EURUSD",
				side: TradeSide.Long,
				status,
				entryDate: new Date(entry),
				entryPrice: String(100 + ((index * 7) % 11)),
				quantity: "1",
				exitDate: isClosed ? new Date(last.exit) : null,
				netPnl: isClosed ? String([-20, -5, 0, 10, 35][random(5)]) : null,
			};
		});
		await db.insert(schema.trades).values(rows);
	});

	afterAll(async () => {
		if (!db || !portfolioId) return;
		await db
			.delete(schema.portfolios)
			.where(orm.eq(schema.portfolios.id, portfolioId));
	});

	it.each([
		UTC_DAY,
		{ timeZone: "Asia/Bangkok", dayEndsAt: 0 },
		{ timeZone: "America/New_York", dayEndsAt: 0 },
		{ timeZone: "Asia/Bangkok", dayEndsAt: 5 },
		{ timeZone: "America/New_York", dayEndsAt: 17 },
	])(
		"gives the same trades as the groups in $timeZone with a day end at $dayEndsAt",
		async (clock) => {
			const { accounts, closed } = await scopes.loadClosedScope(ALICE, {
				portfolioId,
				...clock,
			});
			const [{ history }] = accounts;
			expect(closed.length).toBeGreaterThan(150);
			const adds = await loadLosingAdds(ALICE, [portfolioId]);
			const groupings = [
				(id: number) =>
					adds.get(id)?.outcome === AddOutcome.Added
						? HabitGroup.AddedToLosing
						: undefined,
				sequenceGroups(history.trades),
				dayOrderGroups(history.trades, clock),
				waitGroups(history.trades),
			];
			for (const habit of Object.values(HabitGroup)) {
				const expected = closed
					.map(({ id }) => id)
					.filter((id) => groupings.some((groupOf) => groupOf(id) === habit))
					.sort(byId);
				expect(expected.length, habit).toBeGreaterThan(0);
				expect(await idsFor({ habits: [habit] }, clock), habit).toEqual(
					expected,
				);
			}
		},
	);

	it("gives one trade the same check as the whole account does", async () => {
		// A trade after a close without a time, and one after a close before its entry.
		const day = (date: number) => new Date(Date.UTC(2026, 2, date));
		const badCloses = [
			{ symbol: "NO-TIME", exitDate: null },
			{ symbol: "WRONG-TIME", exitDate: day(1) },
		];
		await db.insert(schema.trades).values(
			badCloses.flatMap(({ symbol, exitDate }) =>
				[
					{ entryDate: day(5), exitDate },
					{ entryDate: day(6), exitDate: day(7) },
				].map((dates) => ({
					userId: ALICE,
					portfolioId,
					symbol,
					side: TradeSide.Long,
					status: TradeStatus.Closed,
					entryPrice: "100",
					quantity: "1",
					...dates,
				})),
			),
		);
		const rows = await db
			.select()
			.from(schema.trades)
			.where(
				orm.and(
					orm.eq(schema.trades.portfolioId, portfolioId),
					orm.eq(schema.trades.userId, ALICE),
				),
			);
		const all = await loadLosingAdds(ALICE, [portfolioId]);
		const single = await Promise.all(
			rows.map(
				async (row) => [row.id, await loadLosingAdd(ALICE, row)] as const,
			),
		);
		expect(single).toEqual(rows.map(({ id }) => [id, all.get(id) ?? null]));
	});

	it("gives the same trades as each session", async () => {
		const { closed } = await scopes.loadClosedScope(ALICE, {
			portfolioId,
			...UTC_DAY,
		});
		for (const each of Object.values(TradingSession)) {
			const expected = closed
				.filter(({ entryDate }) => sessionOf(entryDate) === each)
				.map(({ id }) => id)
				.sort(byId);
			expect(await idsFor({ session: each }), each).toEqual(expected);
		}
	});

	it("opens as many trades as the row says, also inside another habit", async () => {
		const scope = { habit: HabitGroup.AfterLoss };
		const data = await insights.getHabitInsights({
			data: {
				portfolioId,
				timeZone: "UTC",
				habits: toHabitGroups(scope.habit),
			},
		});
		const rows = [
			...data.sequence,
			...data.dayOrder,
			...data.waits,
			...data.losingAdds.rows,
		];
		expect(rows.length).toBeGreaterThan(5);
		for (const row of rows) {
			const { habit } = habitGroupSearch(scope, row.key);
			expect(
				await idsFor({ habits: toHabitGroups(habit) }),
				row.name,
			).toHaveLength(row.count);
		}
	});

	it("opens a Trades list with the count of the row, also with an older open trade", async () => {
		const { getTrades } = await import("@/server/getTrades");
		const data = {
			portfolioId,
			timeZone: "UTC",
			dateFrom: new Date(Date.UTC(2026, 2, 17)).toISOString(),
		};
		const totalOf = async (filter: object) =>
			(await getTrades({ data: { ...data, ...filter } })).total;
		const closed = { status: TradeStatus.Closed };
		const [performance, habits] = await Promise.all([
			insights.getPerformanceInsights({ data }),
			insights.getHabitInsights({ data }),
		]);
		const olderOpen = await db.$count(
			schema.trades,
			orm.and(
				orm.eq(schema.trades.portfolioId, portfolioId),
				orm.eq(schema.trades.status, TradeStatus.Open),
				orm.lt(schema.trades.entryDate, new Date(data.dateFrom)),
			),
		);
		expect(olderOpen).toBeGreaterThan(0);
		expect(await totalOf({})).toBeGreaterThan(performance.closedTrades);
		expect(await totalOf(closed)).toBe(performance.closedTrades);
		for (const row of performance.bySession)
			expect(await totalOf({ ...closed, session: row.key }), row.name).toBe(
				row.count,
			);
		for (const row of [
			...habits.sequence,
			...habits.dayOrder,
			...habits.waits,
			...habits.losingAdds.rows,
		])
			expect(await totalOf({ ...closed, habits: [row.key] }), row.name).toBe(
				row.count,
			);
	});

	it("has the same numbers as the charts of Home", async () => {
		const { getAdvancedAnalytics } = await import(
			"@/server/getAdvancedAnalytics"
		);
		const data = { portfolioId, timeZone: "Asia/Bangkok" };
		const [home, performance, habits] = await Promise.all([
			getAdvancedAnalytics({ data }),
			insights.getPerformanceInsights({ data }),
			insights.getHabitInsights({ data }),
		]);
		const summaries = (rows: { key: string; count: number }[]) =>
			new Map(
				rows
					.filter(({ count }) => count > 0)
					.map((row) => [row.key, { ...row, name: "", avgR: undefined }]),
			);
		for (const [shown, known] of [
			[performance.byStrategy, home.byStrategy],
			[performance.bySymbol, home.bySymbol],
			[performance.byWeekday, home.byDayOfWeek],
			[performance.byEntryHour, home.byHour],
		])
			expect(summaries(shown)).toEqual(summaries(known));
		for (const { session: key, count, avgPnl } of home.findings.sessions)
			expect(
				performance.bySession.find((row) => row.key === key),
				key,
			).toMatchObject({ count, avgPnl });
		expect(performance.closedTrades).toBe(home.riskMetrics.closedTrades);
		expect(
			habits.sequence.find(({ key }) => key === HabitGroup.AfterLoss)?.count,
		).toBe(home.findings.sizing?.afterLoss.tradeIds.length);
	});
});
