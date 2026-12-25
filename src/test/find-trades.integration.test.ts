import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { SymbolMatch } from "@/lib/analysis-scope";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { checkTarget } from "../../scripts/db/target";

// `npm run verify` sets VERIFY_DATABASE_URL to a disposable, seeded database.
const verifyUrl = process.env.VERIFY_DATABASE_URL;

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({ requireUserId: async () => session.userId }));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

const ME = "find-me";
const OTHER = "find-other";
const NOTE = "100% textbook_entry, London swept the low";
const THAI = "เข้าเร็วไป รอแท่งเทียนปิดก่อนทุกครั้ง";

describe.skipIf(!verifyUrl)("find trades on the seeded database", () => {
	let findTrades: typeof import("@/server/findActions").findTrades;
	let getTrades: typeof import("@/server/getTrades").getTrades;
	let db: typeof import("@/db").db;
	let schema: typeof import("@/db/schema");
	let mine: number;
	let second: number;
	let theirs: number;

	const find = async (text: string, portfolioId = mine) =>
		findTrades({ data: { portfolioId, text } });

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
		({ findTrades } = await import("@/server/findActions"));
		({ getTrades } = await import("@/server/getTrades"));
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
				{ userId: ME, name: "First", currency: "USD" },
				{ userId: ME, name: "Second", currency: "USD" },
				{ userId: OTHER, name: "Theirs", currency: "USD" },
			])
			.returning({ id: schema.portfolios.id });
		[mine, second, theirs] = accounts.map((account) => account.id);
		const [strategy] = await db
			.insert(schema.strategies)
			.values([
				{ userId: ME, name: "Range fade" },
				{ userId: OTHER, name: "Secret plan" },
			])
			.returning({ id: schema.strategies.id });
		const day = (n: number) => new Date(Date.UTC(2026, 0, n, 10));
		const trade = (
			n: number,
			extra: Partial<typeof schema.trades.$inferInsert> = {},
		) => ({
			userId: ME,
			portfolioId: mine,
			symbol: "XAUUSDm",
			side: TradeSide.Long,
			status: TradeStatus.Closed,
			entryDate: day(n),
			exitDate: day(n),
			netPnl: "50",
			...extra,
		});
		await db.insert(schema.trades).values([
			...[1, 2, 3, 4, 5, 6, 7].map((n) => trade(n)),
			trade(8, {
				notes: NOTE,
				initialRiskAmount: "25",
				initialRiskSnapshot: {
					accountCurrency: "USD",
				} as typeof schema.trades.$inferInsert.initialRiskSnapshot,
			}),
			// The oldest one, so only its status can put it first.
			trade(1, {
				status: TradeStatus.Open,
				exitDate: null,
				netPnl: null,
				entryDate: new Date("2025-01-01T10:00:00Z"),
			}),
			trade(9, { symbol: "EURUSD", notes: THAI, setupId: strategy.id }),
			trade(10, { symbol: "EURGBP" }),
			trade(11, { portfolioId: second, notes: "second account words" }),
			trade(12, {
				userId: OTHER,
				portfolioId: theirs,
				notes: "other user words",
				setupId: strategy.id + 1,
			}),
		]);
		session.userId = ME;
	});

	afterAll(async () => {
		if (!db) return;
		await db.delete(schema.user).where(inArray(schema.user.id, [ME, OTHER]));
	});

	it("lists open trades first, then the newest closed ones, with a limit", async () => {
		const { trades, hasMore } = await find("xau");
		expect(trades.map((trade) => trade.status)).toEqual([
			TradeStatus.Open,
			...Array(5).fill(TradeStatus.Closed),
		]);
		expect(trades[1]).toMatchObject({
			context: { text: NOTE, isMatch: false },
			realizedR: 2,
		});
		expect(hasMore).toBe(true);
	});

	it("counts a symbol as the Trades list counts it", async () => {
		const { symbols } = await find("xau");
		expect(symbols).toEqual([{ symbol: "XAUUSDm", count: 9 }]);
		const list = await getTrades({
			data: {
				portfolioId: mine,
				symbol: "XAUUSDm",
				symbolMatch: SymbolMatch.Exact,
			},
		});
		expect(list.total).toBe(9);
	});

	it("finds the gold symbols by the name gold", async () => {
		expect((await find("gold")).symbols).toEqual([
			{ symbol: "XAUUSDm", count: 9 },
		]);
		expect((await find("Gold london")).trades).toHaveLength(1);
	});

	it("matches notes in English and Thai, and the strategy", async () => {
		expect((await find("LONDON")).trades).toHaveLength(1);
		expect((await find("แท่งเทียน")).trades).toMatchObject([
			{ symbol: "EURUSD", context: { text: THAI, isNote: true } },
		]);
		expect((await find("range fade")).trades).toMatchObject([
			{ symbol: "EURUSD", context: { text: "Range fade", isNote: false } },
		]);
	});

	it("needs every word, each in any of the three places", async () => {
		expect((await find("london xau")).trades).toHaveLength(1);
		expect((await find("london eur")).trades).toHaveLength(0);
	});

	it.each(["%", "_"])(
		"reads %s as a character, not a wildcard",
		async (text) => {
			const { trades, symbols } = await find(text);
			expect(trades).toMatchObject([{ context: { text: NOTE } }]);
			expect(symbols).toEqual([]);
		},
	);

	it("finds nothing for a lone backslash", async () => {
		expect((await find("\\")).trades).toEqual([]);
	});

	it("never finds a trade of another account or another user", async () => {
		expect((await find("words")).trades).toEqual([]);
		expect((await find("secret")).trades).toEqual([]);
		expect(await find("xau", theirs)).toEqual({
			trades: [],
			symbols: [],
			hasMore: false,
		});
		expect((await find("second account", second)).trades).toHaveLength(1);
		session.userId = OTHER;
		expect((await find("xau", mine)).trades).toEqual([]);
		session.userId = ME;
	});

	it("hides a strategy name that belongs to another user", async () => {
		const [strategy] = await db
			.select({ id: schema.strategies.id })
			.from(schema.strategies)
			.where(eq(schema.strategies.userId, OTHER));
		await db
			.update(schema.trades)
			.set({ setupId: strategy.id })
			.where(eq(schema.trades.symbol, "EURGBP"));
		expect((await find("secret")).trades).toEqual([]);
	});

	it("refuses text that is empty or too long", async () => {
		await expect(find("  ")).rejects.toThrow();
		await expect(find("x".repeat(101))).rejects.toThrow();
	});
});
