import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Broker } from "@/lib/broker";
import { BROKER_SYNC_SOURCES } from "@/lib/import-record";
import { TradeSide, TradeStatus } from "@/lib/trade";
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
const HOUR = 3_600_000;
const NOW = Date.now();
const before = (ms: number) => new Date(NOW - ms);

describe.skipIf(!verifyUrl)("Home on the seeded database", () => {
	let home: typeof import("@/server/homeActions");
	let reads: typeof import("@/server/getTrades");
	let analytics: typeof import("@/server/getAnalytics");
	let calendar: typeof import("@/server/calendarActions");
	let db: typeof import("@/db").db;
	let schema: typeof import("@/db/schema");
	let orm: typeof import("drizzle-orm");
	let portfolioId = 0;

	const scope = () => ({ portfolioId, timeZone: "UTC" });
	const row = (values: object) => ({
		userId: ALICE,
		portfolioId,
		symbol: "EURUSD",
		side: TradeSide.Long,
		status: TradeStatus.Open,
		quantity: "1",
		entryPrice: "1.1",
		entryDate: before(HOUR),
		...values,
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
		home = await import("@/server/homeActions");
		reads = await import("@/server/getTrades");
		analytics = await import("@/server/getAnalytics");
		calendar = await import("@/server/calendarActions");
		session.userId = ALICE;
		[{ id: portfolioId }] = await db
			.insert(schema.portfolios)
			.values({ userId: ALICE, name: "Home fixture", reviewTimezone: "UTC" })
			.returning({ id: schema.portfolios.id });
		const [connection] = await db
			.insert(schema.brokerConnections)
			.values({
				userId: ALICE,
				portfolioId,
				broker: Broker.Exness,
				externalAccountId: "home-fixture",
				encryptedKey: "not-a-key",
				keyHint: "0000",
			})
			.returning({ id: schema.brokerConnections.id });
		await db.insert(schema.brokerPositionPrices).values({
			connectionId: connection.id,
			ticket: "T1",
			currency: "USD",
			price: "1.2",
			floatingResult: "12.34",
			readAt: before(HOUR / 2),
		});
		const [lead] = await db
			.insert(schema.trades)
			.values([
				row({
					symbol: "OLDOPEN",
					entryDate: new Date("2023-01-05T10:00:00Z"),
				}),
				row({
					symbol: "PRICED",
					brokerSource: BROKER_SYNC_SOURCES[Broker.Exness],
					brokerTicket: "T1",
				}),
				row({ symbol: "PENDING", status: TradeStatus.Pending }),
				row({
					status: TradeStatus.Closed,
					netPnl: "-30",
					exitDate: before(600_000),
					notes: "Too early.",
				}),
				row({
					status: TradeStatus.Closed,
					netPnl: "50",
					entryDate: new Date("2026-02-10T10:00:00Z"),
					exitDate: new Date("2026-02-10T11:00:00Z"),
				}),
				// A row of another user on this account must never count or show.
				row({ userId: BOB, symbol: "FOREIGN" }),
				row({
					userId: BOB,
					status: TradeStatus.Closed,
					netPnl: "999",
					exitDate: before(600_000),
				}),
			])
			.returning({ id: schema.trades.id });
		// A leg of a grouped position is in no list and in no total.
		await db
			.insert(schema.trades)
			.values(row({ symbol: "LEG", groupedIntoId: lead.id }));
	});

	afterAll(async () => {
		session.userId = "";
		if (!db || !portfolioId) return;
		await db
			.delete(schema.trades)
			.where(orm.eq(schema.trades.portfolioId, portfolioId));
		await db
			.delete(schema.portfolios)
			.where(orm.eq(schema.portfolios.id, portfolioId));
	});

	it("refuses another user, and a visitor without a session", async () => {
		const reads = [
			() => home.getHomeToday({ data: scope() }),
			() => home.getOpenPositions({ data: { portfolioId } }),
			() => home.getReviewFocus({ data: { portfolioId } }),
		];
		for (const [userId, message] of [
			[BOB, "Account not found."],
			["", "Unauthorized"],
		]) {
			session.userId = userId;
			for (const read of reads) await expect(read()).rejects.toThrow(message);
		}
		await expect(home.getHomeTrades({ data: scope() })).rejects.toThrow(
			"Unauthorized",
		);
		// A scope holds the rows of the user only, as in `getAnalytics`.
		session.userId = BOB;
		const { count, avgPnl } = await home.getHomeTrades({ data: scope() });
		expect({ count, avgPnl }).toEqual({ count: 1, avgPnl: 999 });
		session.userId = ALICE;
	});

	it("shows the same open trades as Trades, also an old one", async () => {
		const positions = await home.getOpenPositions({ data: { portfolioId } });
		const listed = await reads.getTrades({
			data: { ...scope(), status: TradeStatus.Open },
		});
		expect(positions.map(({ symbol }) => symbol)).toEqual([
			"PRICED",
			"OLDOPEN",
		]);
		expect(positions.map(({ id }) => id)).toEqual(
			listed.trades.map(({ id }) => id),
		);
		expect(positions[0]).toMatchObject({
			floatingResult: "12.34",
			broker: Broker.Exness,
		});
	});

	// Ten minutes ago can be yesterday, so this compares with Calendar and not with a number.
	it("adds up today from the exits of today and the open trades with a price", async () => {
		const today = await home.getHomeToday({ data: scope() });
		const days = await calendar.getDailyResults({
			data: {
				...scope(),
				from: `${today.dayKey}T00:00:00.000Z`,
				to: new Date(NOW + HOUR).toISOString(),
			},
		});
		expect(today.closed.result).toBe(days.days[today.dayKey]?.netPnl ?? 0);
		expect(today.open).toMatchObject({
			result: 12.34,
			count: 2,
			pricedCount: 1,
		});
		expect(today.rules).toBeNull();
	});

	it("has the count, the days and the latest trades of the same scope as the totals", async () => {
		const [trades, { stats, resultCurve }] = await Promise.all([
			home.getHomeTrades({ data: scope() }),
			analytics.getAnalytics({ data: scope() }),
		]);
		expect(trades.count).toBe(stats.totalTrades);
		expect(trades.count).toBe(2);
		expect(trades.avgPnl).toBe(10);
		expect(resultCurve.at(-1)?.performance).toBe(stats.totalPnL);
		expect(trades.latest.map(({ netPnl }) => Number(netPnl))).toEqual([
			-30, 50,
		]);
		expect(trades.days.map(({ firstNote }) => firstNote)).toEqual([
			null,
			"Too early.",
		]);
	});
});
