import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { AccountGroupScope } from "@/lib/account-scope";
import type { TradeFilter } from "@/lib/analysis-scope";
import { HabitGroup } from "@/lib/insights";
import { TradeConfidence, TradeSide, TradeStatus } from "@/lib/trade";
import { SortDirection, TradeSortField } from "@/lib/trade-sort";
import { BulkTradeAction } from "@/lib/trade-tag";
import {
	boundEnd,
	boundStart,
	type DayClock,
	screenClock,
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
const ALICE_STRATEGY = 1;
const HOUR = 3_600_000;
const FIRST = Date.parse("2026-03-02T00:00:00Z");
/** Every 7 hours, so the trades meet each hour of a day, also 01:00 in Bangkok. */
const STEP = 7 * HOUR;
const TRADES = 60;
const MONTH = { year: 2026, month: 3, from: "2026-03-01", to: "2026-04-01" };
const DEVICE = { timeZone: "Asia/Tokyo", dayEndsAt: 0 };
/** Only trades of accounts that a request must not read have this symbol. */
const SECRET = "SECRETX";

const ACCOUNTS: (DayClock & { name: string })[] = [
	{ name: "Bangkok fixture", timeZone: "Asia/Bangkok", dayEndsAt: 5 },
	{ name: "New York fixture", timeZone: "America/New_York", dayEndsAt: 17 },
	{ name: "Midnight fixture", timeZone: "UTC", dayEndsAt: 0 },
];

type Filter = Omit<TradeFilter, "portfolioId">;
const FILTERS: [string, Filter][] = [
	["no filter", {}],
	["a symbol", { symbol: "XAUUSD" }],
	["a side", { side: TradeSide.Short }],
	["a weekday", { weekday: 2 }],
	["an entry hour", { entryHour: 1 }],
	["a habit", { habits: [HabitGroup.AfterLoss] }],
	["closed trades", { status: TradeStatus.Closed }],
	["one week", { dateFrom: "2026-03-09", dateTo: "2026-03-15" }],
	["one day", { dateFrom: "2026-03-10", dateTo: "2026-03-10" }],
	[
		"a week and a symbol",
		{ dateFrom: "2026-03-09", dateTo: "2026-03-15", symbol: "EURUSD" },
	],
];

const sumOf = (values: number[]) =>
	Math.round(values.reduce((sum, value) => sum + value, 0) * 100) / 100;

describe.skipIf(!verifyUrl)("all accounts together", () => {
	let db: typeof import("@/db").db;
	let schema: typeof import("@/db/schema");
	let server: Awaited<ReturnType<typeof loadServer>>;
	let own: (DayClock & { id: number })[] = [];
	let euroId = 0;
	let deletedId = 0;
	let bobId = 0;

	const loadServer = async () => ({
		...(await import("@/server/getTrades")),
		...(await import("@/server/homeActions")),
		...(await import("@/server/findActions")),
		...(await import("@/server/getAnalytics")),
		...(await import("@/server/getAdvancedAnalytics")),
		...(await import("@/server/getInsights")),
		...(await import("@/server/calendarActions")),
		...(await import("@/server/strategyActions")),
		...(await import("@/server/exportActions")),
		...(await import("@/server/tagActions")),
	});

	const group = (ids: number[]): AccountGroupScope => ({
		currency: "USD",
		ids,
	});
	const all = () => group(own.map(({ id }) => id));
	const ofGroup = (filter: Filter = {}) => ({
		...filter,
		...DEVICE,
		portfolioId: all(),
	});
	/** The same request for one account, as its own page sends it. */
	const ofEach = (filter: Filter = {}) =>
		own.map(({ id, ...clock }) => ({
			...filter,
			...clock,
			portfolioId: id,
			...(filter.dateFrom && { dateFrom: boundStart(filter.dateFrom, clock) }),
			...(filter.dateTo && { dateTo: boundEnd(filter.dateTo, clock) }),
		}));
	const sorted = {
		sort: TradeSortField.Day,
		dir: SortDirection.Desc,
		page: 1,
	} as const;

	async function addAccount(
		userId: string,
		account: DayClock & { name: string; currency?: string },
		symbols: string[],
	) {
		const [{ id }] = await db
			.insert(schema.portfolios)
			.values({
				userId,
				name: account.name,
				currency: account.currency ?? "USD",
				reviewTimezone: account.timeZone,
				dayEndsAt: account.dayEndsAt,
			})
			.returning({ id: schema.portfolios.id });
		await db.insert(schema.trades).values(
			Array.from({ length: TRADES }, (_, index) => {
				const entry = FIRST + index * STEP + id * 60_000;
				const result =
					index % 20 === 19
						? { status: TradeStatus.Open }
						: {
								status: TradeStatus.Closed,
								exitDate: new Date(entry + 5 * HOUR),
								exitPrice: "1",
								netPnl: String(((index * 37 + id) % 90) - 40.25),
							};
				return {
					userId,
					portfolioId: id,
					symbol: symbols[index % symbols.length],
					side: index % 3 ? TradeSide.Long : TradeSide.Short,
					entryDate: new Date(entry),
					entryPrice: "1",
					quantity: "1",
					initialRiskAmount: index % 2 ? "25" : null,
					setupId: userId === ALICE && index % 4 ? ALICE_STRATEGY : null,
					...result,
				};
			}),
		);
		await db.insert(schema.cashFlows).values({
			userId,
			portfolioId: id,
			amount: "1000",
			kind: "DEPOSIT",
			occurredAt: new Date("2026-03-01T00:00:00Z"),
		});
		return id;
	}

	beforeAll(async () => {
		const target = checkTarget({ ...process.env, DATABASE_URL: verifyUrl });
		if (!target.ok || !target.database.startsWith("jottrade_test_"))
			throw new Error("This test needs a disposable jottrade_test_* database.");
		if (process.env.DATABASE_URL !== verifyUrl)
			throw new Error("DATABASE_URL must equal VERIFY_DATABASE_URL.");
		({ db } = await import("@/db"));
		schema = await import("@/db/schema");
		server = await loadServer();
		const { eq } = await import("drizzle-orm");
		own = [];
		for (const { name, ...clock } of ACCOUNTS)
			own.push({
				id: await addAccount(ALICE, { name, ...clock }, ["XAUUSD", "EURUSD"]),
				...screenClock(
					{ reviewTimezone: clock.timeZone, dayEndsAt: clock.dayEndsAt },
					DEVICE,
				),
			});
		const midnight = { timeZone: "UTC", dayEndsAt: 0 };
		euroId = await addAccount(
			ALICE,
			{ name: "Euro fixture", currency: "EUR", ...midnight },
			[SECRET],
		);
		deletedId = await addAccount(
			ALICE,
			{ name: "Deleted fixture", ...midnight },
			[SECRET],
		);
		await db
			.delete(schema.portfolios)
			.where(eq(schema.portfolios.id, deletedId));
		bobId = await addAccount(BOB, { name: "Bob fixture", ...midnight }, [
			SECRET,
		]);
		session.userId = ALICE;
	});

	afterAll(() => {
		session.userId = "";
	});

	describe.each(FILTERS)("with %s", (_, filter) => {
		it("adds the totals of the accounts", async () => {
			const [total, ...parts] = await Promise.all(
				[ofGroup(filter), ...ofEach(filter)].map((data) =>
					server.getAnalytics({ data }),
				),
			);
			for (const key of [
				"totalPnL",
				"totalTrades",
				"winningTrades",
				"losingTrades",
				"activeTrades",
				"totalBalance",
				"openingBalance",
				"netDeposits",
			] as const)
				expect([key, total.stats[key]]).toEqual([
					key,
					sumOf(parts.map(({ stats }) => stats[key])),
				]);
			expect(total.stats.totalTrades).toBeGreaterThan(0);
			expect(total.equityCurve.at(-1)?.balance).toBe(total.stats.totalBalance);
			expect(total.resultCurve.at(-1)?.performance).toBe(total.stats.totalPnL);
		});

		it("lists the trades of the accounts", async () => {
			const ids = await server.getTradeIds({
				data: { ...ofGroup(filter), ...sorted },
			});
			const each = await Promise.all(
				ofEach(filter).map((data) =>
					server.getTradeIds({ data: { ...data, ...sorted } }),
				),
			);
			expect([...ids].sort((a, b) => a - b)).toEqual(
				each.flat().sort((a, b) => a - b),
			);
			const list = await server.getTrades({
				data: { ...ofGroup(filter), ...sorted },
			});
			expect(list.total).toBe(ids.length);
			expect(list.trades.map(({ id }) => id)).toEqual(
				ids.slice(0, list.pageSize),
			);
			const lists = await Promise.all(
				ofEach(filter).map((data) =>
					server.getTrades({ data: { ...data, ...sorted } }),
				),
			);
			expect(list.closedSummary.netPnl).toBe(
				sumOf(lists.map(({ closedSummary }) => closedSummary.netPnl)),
			);
			for (const [day, { count, netPnl }] of Object.entries(list.days)) {
				expect([day, count, netPnl ?? 0]).toEqual([
					day,
					sumOf(lists.map(({ days }) => days[day]?.count ?? 0)),
					sumOf(lists.map(({ days }) => days[day]?.netPnl ?? 0)),
				]);
			}
			const [middle] = ids.slice(Math.floor(ids.length / 2));
			const neighbours = await server.getTradeNeighbours({
				data: { ...ofGroup(filter), ...sorted, id: middle },
			});
			const at = ids.indexOf(middle);
			expect(neighbours).toMatchObject({
				previousId: ids[at - 1] ?? null,
				nextId: ids[at + 1] ?? null,
				total: ids.length,
			});
		});

		it("adds the days of the accounts, each on its own clock", async () => {
			const [total, ...parts] = await Promise.all(
				[ofGroup(filter), ...ofEach(filter)].map((data) =>
					server.getCalendarData({ data: { ...data, ...MONTH } }),
				),
			);
			const days = new Set(parts.flatMap((part) => Object.keys(part)));
			expect(new Set(Object.keys(total))).toEqual(days);
			for (const day of days) {
				expect(sumOf([total[day].netPnl])).toBe(
					sumOf(parts.map((part) => part[day]?.netPnl ?? 0)),
				);
				expect(total[day].tradeCount).toBe(
					sumOf(parts.map((part) => part[day]?.tradeCount ?? 0)),
				);
			}
		});

		it("counts the same trades in Insights, Home and the filter options", async () => {
			const data = ofGroup(filter);
			const [insights, home, habits, advanced, [count], analytics] =
				await Promise.all([
					server.getPerformanceInsights({ data }),
					server.getHomeTrades({ data }),
					server.getHabitInsights({ data }),
					server.getAdvancedAnalytics({ data }),
					server.getTradeCounts({ data: { filters: [data] } }),
					server.getAnalytics({ data }),
				]);
			const { totalTrades, totalPnL } = analytics.stats;
			expect(insights.closedTrades).toBe(totalTrades);
			expect(home.count).toBe(totalTrades);
			expect(habits.closedTrades).toBe(totalTrades);
			expect(advanced.riskMetrics.closedTrades).toBe(totalTrades);
			expect(sumOf(insights.byWeekday.map(({ totalPnl }) => totalPnl))).toBe(
				totalPnL,
			);
			expect(sumOf(advanced.byHour.map(({ totalPnl }) => totalPnl))).toBe(
				totalPnL,
			);
			const ids = await server.getTradeIds({ data: { ...data, ...sorted } });
			expect(count).toBe(ids.length);
		});
	});

	it("gives no figure that the mix of large and small accounts would decide", async () => {
		const [{ riskMetrics, findings }, { usualRisk }] = await Promise.all([
			server.getAdvancedAnalytics({ data: ofGroup() }),
			server.getHabitInsights({ data: ofGroup() }),
		]);
		expect(findings.sizing).toBeNull();
		expect(usualRisk).toBeNull();
		expect(riskMetrics.sharpe).toEqual({ value: null, days: 0 });
		expect(riskMetrics.maxDrawdown).toMatchObject({
			percent: null,
			percentDays: null,
		});
		expect(riskMetrics.maxDrawdown.dollars).toBeGreaterThan(0);
	});

	it("exports each trade with its account", async () => {
		const { csv, rowCount } = await server.exportTradesCsv({
			data: { ...ofGroup(), ...sorted },
		});
		expect(rowCount).toBe(TRADES * own.length);
		for (const { name } of ACCOUNTS)
			expect(csv.split(name).length - 1).toBe(TRADES);
	});

	/** Every server function that takes the scope. */
	const readers: [string, (portfolioId: AccountGroupScope) => unknown][] = [
		[
			"getTrades",
			(portfolioId) =>
				server.getTrades({ data: { portfolioId, ...DEVICE, ...sorted } }),
		],
		[
			"getTradeCounts",
			(portfolioId) =>
				server.getTradeCounts({
					data: { filters: [{ portfolioId, ...DEVICE }] },
				}),
		],
		[
			"getTradeIds",
			(portfolioId) =>
				server.getTradeIds({ data: { portfolioId, ...DEVICE, ...sorted } }),
		],
		[
			"getHomeTodays",
			(portfolioId) =>
				server.getHomeTodays({ data: { portfolioId, timeZone: "UTC" } }),
		],
		[
			"getOpenPositions",
			(portfolioId) => server.getOpenPositions({ data: { portfolioId } }),
		],
		[
			"getHomeTrades",
			(portfolioId) =>
				server.getHomeTrades({ data: { portfolioId, ...DEVICE } }),
		],
		[
			"findTrades",
			(portfolioId) => server.findTrades({ data: { portfolioId, text: "S" } }),
		],
		[
			"getAnalytics",
			(portfolioId) =>
				server.getAnalytics({ data: { portfolioId, ...DEVICE } }),
		],
		[
			"getAdvancedAnalytics",
			(portfolioId) =>
				server.getAdvancedAnalytics({ data: { portfolioId, ...DEVICE } }),
		],
		[
			"getPerformanceInsights",
			(portfolioId) =>
				server.getPerformanceInsights({ data: { portfolioId, ...DEVICE } }),
		],
		[
			"getHabitInsights",
			(portfolioId) =>
				server.getHabitInsights({ data: { portfolioId, ...DEVICE } }),
		],
		[
			"getCalendarData",
			(portfolioId) =>
				server.getCalendarData({ data: { portfolioId, ...DEVICE, ...MONTH } }),
		],
		[
			"getCalendarRuleBreaks",
			(portfolioId) =>
				server.getCalendarRuleBreaks({
					data: { portfolioId, ...DEVICE, ...MONTH },
				}),
		],
		[
			"getHasWeekendTrades",
			(portfolioId) =>
				server.getHasWeekendTrades({ data: { portfolioId, ...DEVICE } }),
		],
		[
			"getDailyResults",
			(portfolioId) =>
				server.getDailyResults({
					data: { portfolioId, ...DEVICE, to: "2026-12-31" },
				}),
		],
		[
			"getStrategyPerformance",
			(portfolioId) =>
				server.getStrategyPerformance({
					data: { portfolioId, ...DEVICE, strategyId: ALICE_STRATEGY },
				}),
		],
		[
			"exportTradesCsv",
			async (portfolioId) => {
				const { csv, rowCount } = await server.exportTradesCsv({
					data: { portfolioId, ...DEVICE, ...sorted },
				});
				return { csv, rowCount };
			},
		],
	];

	describe.each(readers)("%s", (_, read) => {
		it("reads nothing for an empty list, a foreign, a deleted or a euro account", async () => {
			const empty = await read(group([]));
			expect(JSON.stringify(empty)).not.toMatch(
				/XAUUSD|EURUSD|SECRETX|"id":\d/,
			);
			for (const id of [bobId, deletedId, euroId, 2_000_000_000])
				expect(await read(group([id]))).toEqual(empty);
		});

		it("keeps only the accounts of the user from a mixed list", async () => {
			const mixed = await read(
				group([bobId, own[0].id, deletedId, euroId, own[0].id]),
			);
			expect(mixed).toEqual(await read(group([own[0].id])));
			expect(JSON.stringify(mixed)).not.toContain(SECRET);
		});

		it("gives another user nothing of these accounts", async () => {
			session.userId = BOB;
			try {
				expect(await read(all())).toEqual(await read(group([])));
			} finally {
				session.userId = ALICE;
			}
		});
	});

	it("opens and edits a trade only for its owner", async () => {
		const [mine] = await server.getTradeIds({
			data: { ...ofGroup(), ...sorted },
		});
		const open = () =>
			server.getTradeById({ data: { portfolioId: all(), id: mine } });
		const change = {
			action: BulkTradeAction.SetConfidence,
			confidence: TradeConfidence.High,
		} as const;
		const edit = (portfolioId: AccountGroupScope) =>
			server.bulkEditTrades({
				data: { portfolioId, tradeIds: [mine], change },
			});
		session.userId = BOB;
		expect(await open()).toBeNull();
		expect(
			await server.getTradeNeighbours({
				data: { ...ofGroup(), ...sorted, id: mine },
			}),
		).toBeNull();
		await expect(edit(all())).rejects.toThrow();
		await expect(edit(group([bobId, own[0].id]))).rejects.toThrow();
		session.userId = ALICE;
		expect((await open())?.confidence).toBeNull();
		await expect(edit(group([]))).rejects.toThrow("Account not found.");
		await expect(edit(group([euroId]))).rejects.toThrow();
		expect((await open())?.confidence).toBeNull();
		expect(await edit(all())).toEqual({ selected: 1, changed: 1 });
		expect((await open())?.confidence).toBe(TradeConfidence.High);
	});
});
