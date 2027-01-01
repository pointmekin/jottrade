import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { TradeSide, TradeStatus } from "@/lib/trade";
import {
	DEFAULT_SESSIONS,
	DefaultSession,
	type SessionWindow,
	sessionGroups,
	sessionOf,
} from "@/lib/trading-session";
import { checkTarget } from "../../scripts/db/target";

// Runs in `npm run verify` on the seeded database, as habit-filter.integration.test.ts.
const verifyUrl = process.env.VERIFY_DATABASE_URL;

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({
	requireUserId: async () => {
		if (!session.userId) throw new Error("Unauthorized");
		return session.userId;
	},
}));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

const TRADER = "sessions-trader";
const OTHER_TRADER = "sessions-other-trader";
const MINUTE = 60_000;
const DAY = 86_400_000;

/** The days around each clock change of 2026 in London and New York, and a day of each season. */
const DAYS = [
	"2026-01-15",
	"2026-03-07",
	"2026-03-08",
	"2026-03-09",
	"2026-03-28",
	"2026-03-29",
	"2026-03-30",
	"2026-07-15",
	"2026-10-24",
	"2026-10-25",
	"2026-10-26",
	"2026-10-31",
	"2026-11-01",
	"2026-11-02",
].map((day) => Date.parse(day));

const own: SessionWindow[] = [
	{
		key: "night",
		name: "Night",
		startsAt: "22:45",
		endsAt: "03:15",
		timeZone: "America/New_York",
	},
	{
		key: "first-hour",
		name: "First hour",
		startsAt: "09:30",
		endsAt: "10:30",
		timeZone: "America/New_York",
	},
	{
		key: "half-hour-zone",
		name: "Mumbai afternoon",
		startsAt: "14:07",
		endsAt: "15:00",
		timeZone: "Asia/Kolkata",
	},
];

/** Two sessions that share minutes. The app refuses this list, but a clock rule can change later. */
const shared: SessionWindow[] = [
	{ ...DEFAULT_SESSIONS[1], endsAt: "18:00" },
	DEFAULT_SESSIONS[2],
];

describe.skipIf(!verifyUrl)("trading sessions", () => {
	let db: typeof import("@/db").db;
	let schema: typeof import("@/db/schema");
	let orm: typeof import("drizzle-orm");
	let sessionsOf: typeof import("@/db/trading-sessions");
	let server: Awaited<ReturnType<typeof loadServer>>;
	const accountIds: number[] = [];

	const loadServer = async () => ({
		...(await import("@/server/getTrades")),
		...(await import("@/server/getInsights")),
		...(await import("@/server/getAdvancedAnalytics")),
		...(await import("@/server/savedViewActions")),
		...(await import("@/server/tradingSessionActions")),
		...(await import("@/server/getAnalytics")),
	});

	const totalOf = async (
		key: string,
		portfolioId: Parameters<
			typeof server.getTrades
		>[0]["data"]["portfolioId"] = accountIds[0],
	) =>
		(
			await server.getTrades({
				data: {
					portfolioId,
					timeZone: "UTC",
					status: TradeStatus.Closed,
					session: key,
				},
			})
		).total;

	beforeAll(async () => {
		const target = checkTarget({ ...process.env, DATABASE_URL: verifyUrl });
		if (!target.ok || !target.database.startsWith("jottrade_test_"))
			throw new Error("This test needs a disposable jottrade_test_* database.");
		if (process.env.DATABASE_URL !== verifyUrl)
			throw new Error("DATABASE_URL must equal VERIFY_DATABASE_URL.");
		({ db } = await import("@/db"));
		schema = await import("@/db/schema");
		orm = await import("drizzle-orm");
		sessionsOf = await import("@/db/trading-sessions");
		server = await loadServer();
		session.userId = TRADER;
		await db.insert(schema.user).values(
			[TRADER, OTHER_TRADER].map((id) => ({
				id,
				name: id,
				email: `${id}@jottrade.test`,
				emailVerified: true,
			})),
		);
		for (const zone of ["Asia/Bangkok", "America/New_York"]) {
			const [{ id }] = await db
				.insert(schema.portfolios)
				.values({
					userId: TRADER,
					name: zone,
					currency: "USD",
					reviewTimezone: zone,
					dayEndsAt: 17,
				})
				.returning({ id: schema.portfolios.id });
			accountIds.push(id);
		}
		// Every 15 minutes, and the minute before, so each edge of each window has a trade.
		const entries = DAYS.flatMap((day) =>
			Array.from({ length: DAY / (15 * MINUTE) }, (_, index) => [
				day + index * 15 * MINUTE,
				day + index * 15 * MINUTE + 15 * MINUTE - 1000,
			]).flat(),
		);
		await db.insert(schema.trades).values(
			entries.map((entry, index) => ({
				userId: TRADER,
				portfolioId: accountIds[index % 5 === 0 ? 1 : 0],
				symbol: "EURUSD",
				side: TradeSide.Long,
				status: index % 50 === 0 ? TradeStatus.Open : TradeStatus.Closed,
				entryDate: new Date(entry),
				exitDate: index % 50 === 0 ? null : new Date(entry + 5 * MINUTE),
				netPnl: index % 50 === 0 ? null : String((index % 7) - 3),
			})),
		);
	});

	afterAll(async () => {
		if (!db) return;
		await db
			.delete(schema.user)
			.where(orm.inArray(schema.user.id, [TRADER, OTHER_TRADER]));
	});

	it.each([
		["the sessions of JotTrade", DEFAULT_SESSIONS],
		["minutes, midnight and a zone with a half hour", own],
		["two sessions that share minutes", shared],
	])(
		"gives the same trades in SQL and in TypeScript for %s",
		async (_, list) => {
			await sessionsOf.saveSessions(TRADER, list);
			const rows = await db
				.select({
					id: schema.trades.id,
					entryDate: schema.trades.entryDate,
				})
				.from(schema.trades)
				.where(orm.eq(schema.trades.userId, TRADER));
			const { sessionCondition } = await import("@/db/trade-habit");
			let total = 0;
			for (const { key } of sessionGroups(list)) {
				const found = await db
					.select({ id: schema.trades.id })
					.from(schema.trades)
					.where(
						orm.and(
							orm.eq(schema.trades.userId, TRADER),
							sessionCondition({ session: key, sessions: list }),
						),
					);
				const expected = rows.filter(
					({ entryDate }) => sessionOf(list, entryDate) === key,
				);
				expect(expected.length, key).toBeGreaterThan(0);
				expect(new Set(found.map(({ id }) => id)), key).toEqual(
					new Set(expected.map(({ id }) => id)),
				);
				total += found.length;
			}
			expect(total).toBe(rows.length);
		},
	);

	it("opens Trades with the count of each row, and the rows add up, for one account and for all", async () => {
		await server.saveTradingSessions({ data: { sessions: own } });
		for (const portfolioId of [
			accountIds[0],
			{ currency: "USD", ids: accountIds },
		]) {
			const data = { portfolioId, timeZone: "UTC" };
			const [performance, { findings }] = await Promise.all([
				server.getPerformanceInsights({ data }),
				server.getAdvancedAnalytics({ data }),
			]);
			expect(performance.bySession.map(({ name }) => name)).toEqual([
				...own.map(({ name }) => name),
				"Other",
			]);
			for (const { key, count, name } of performance.bySession) {
				expect(await totalOf(key, portfolioId), name).toBe(count);
				expect(findings.sessions.find((row) => row.key === key)?.count).toBe(
					count,
				);
				expect(
					performance.cells
						.filter((cell) => cell.session === key)
						.reduce((sum, cell) => sum + cell.count, 0),
				).toBe(count);
			}
			expect(
				performance.bySession.reduce((sum, { count }) => sum + count, 0),
			).toBe(performance.closedTrades);
		}
	});

	it("keeps an open trade in the session of its entry", async () => {
		const list = await server.getTrades({
			data: {
				portfolioId: accountIds[1],
				timeZone: "UTC",
				status: TradeStatus.Open,
				session: "night",
			},
		});
		expect(list.total).toBeGreaterThan(0);
		for (const { entryDate } of list.trades)
			expect(sessionOf(own, entryDate)).toBe("night");
	});

	it("opens a renamed session with an old link, and gives a removed one no trades", async () => {
		await server.saveTradingSessions({ data: { sessions: DEFAULT_SESSIONS } });
		const before = await totalOf(DefaultSession.London);
		const [asia, london, newYork] = DEFAULT_SESSIONS;
		await server.saveTradingSessions({
			data: { sessions: [{ ...london, name: "Europe" }, newYork] },
		});
		expect(await totalOf(DefaultSession.London)).toBe(before);
		expect(await totalOf(asia.key)).toBe(0);
	});

	it("takes a removed session out of a saved view, and counts it", async () => {
		await server.createSavedView({
			data: {
				name: "Asia longs",
				portfolioId: null,
				scope: {
					session: DefaultSession.Asia,
					side: TradeSide.Long,
					period: "all",
				},
			},
		});
		const [view] = await server.getSavedViews();
		expect(view.droppedFilters).toBe(1);
		expect(view.scope.session).toBeUndefined();
		expect(view.scope.side).toBe(TradeSide.Long);
		await server.saveTradingSessions({ data: { sessions: DEFAULT_SESSIONS } });
		const [again] = await server.getSavedViews();
		expect(again).toMatchObject({
			droppedFilters: 0,
			scope: { session: DefaultSession.Asia },
		});
	});

	it("refuses a time zone that the database does not know", async () => {
		const [first] = DEFAULT_SESSIONS;
		await expect(
			sessionsOf.saveSessions(TRADER, [
				{ ...first, timeZone: "America/New_Town" },
			]),
		).rejects.toThrow("does not know the time zone America/New_Town");
	});

	it("keeps the list of each trader apart, and starts a new trader with the JotTrade list", async () => {
		await server.saveTradingSessions({ data: { sessions: own } });
		session.userId = OTHER_TRADER;
		expect(await server.getTradingSessions()).toEqual({
			sessions: DEFAULT_SESSIONS,
			isChangeUnseen: false,
		});
		session.userId = "";
		await expect(server.getTradingSessions()).rejects.toThrow("Unauthorized");
		await expect(
			server.saveTradingSessions({ data: { sessions: own } }),
		).rejects.toThrow("Unauthorized");
		session.userId = TRADER;
		expect((await server.getTradingSessions()).sessions).toEqual(own);
	});

	it("says one time that the windows changed", async () => {
		const unseen = { isChangeUnseen: true };
		const setUnseen = () =>
			db
				.update(schema.tradingSessionSettings)
				.set(unseen)
				.where(orm.eq(schema.tradingSessionSettings.userId, TRADER));
		await setUnseen();
		expect(await server.getTradingSessions()).toMatchObject(unseen);
		await server.dismissSessionChange();
		expect((await server.getTradingSessions()).isChangeUnseen).toBe(false);
		await setUnseen();
		await server.saveTradingSessions({ data: { sessions: own } });
		expect((await server.getTradingSessions()).isChangeUnseen).toBe(false);
	});
});
