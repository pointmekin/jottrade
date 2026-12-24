// @vitest-environment node
import { randomUUID } from "node:crypto";
import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { Broker } from "@/lib/broker";
import { ImportAction } from "@/lib/import-batch";
import { PriceGap } from "@/lib/open-position";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { checkTarget } from "../../scripts/db/target";
import {
	FAKE_BINANCE_KEY,
	FAKE_BINANCE_SECRET,
	type FakeBinance,
	HOUR_MS,
	sampleBinance,
	startFakeBinance,
} from "../../scripts/verify/fake-binance";

// Runs in `npm run verify` on the seeded database, as broker-sync.integration.test.ts.
const verifyUrl = process.env.VERIFY_DATABASE_URL;

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({
	requireUserId: async () => {
		if (!session.userId) throw new Error("Unauthorized");
		return session.userId;
	},
}));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

const KEY = { apiKey: FAKE_BINANCE_KEY, privateKey: FAKE_BINANCE_SECRET };
const ago = (hours: number) => new Date(Date.now() - hours * HOUR_MS);

describe.skipIf(!verifyUrl)("Binance sync on the seeded database", () => {
	let broker: typeof import("@/server/brokerActions");
	let imports: typeof import("@/server/importActions");
	let db: typeof import("@/db").db;
	let schema: typeof import("@/db/schema");
	let orm: typeof import("drizzle-orm");
	let account: FakeBinance;
	let binance: Awaited<ReturnType<typeof startFakeBinance>>;
	const users: string[] = [];

	beforeAll(async () => {
		const target = checkTarget({ ...process.env, DATABASE_URL: verifyUrl });
		if (!target.ok || !target.database.startsWith("jottrade_test_"))
			throw new Error(
				"These tests need a disposable jottrade_test_* database.",
			);
		if (process.env.DATABASE_URL !== verifyUrl)
			throw new Error("DATABASE_URL must equal VERIFY_DATABASE_URL.");
		({ db } = await import("@/db"));
		schema = await import("@/db/schema");
		orm = await import("drizzle-orm");
		broker = await import("@/server/brokerActions");
		imports = await import("@/server/importActions");
	});
	beforeEach(async () => {
		account = sampleBinance();
		binance = await startFakeBinance(account);
		vi.stubEnv("BINANCE_API_URL", binance.url);
		session.userId = `binance-${randomUUID()}`;
		users.push(session.userId);
		await db.insert(schema.user).values({
			id: session.userId,
			name: "Binance Fixture",
			email: `${session.userId}@jottrade.test`,
			emailVerified: false,
		});
	});
	afterEach(() => {
		binance.stop();
		vi.unstubAllEnvs();
	});
	// The browser suite runs next on the same database.
	afterAll(async () => {
		if (users.length)
			await db.delete(schema.user).where(orm.inArray(schema.user.id, users));
	});

	const connect = (portfolioId: number | null = null) =>
		broker.connectBroker({
			data: { broker: Broker.Binance, accountId: "", ...KEY, portfolioId },
		});
	const sync = (connectionId: number) =>
		broker.syncBroker({ data: { connectionId } });
	const view = async () => (await broker.getBrokerConnections())[0];
	const readTrades = (portfolioId: number) =>
		db
			.select()
			.from(schema.trades)
			.where(orm.eq(schema.trades.portfolioId, portfolioId))
			.orderBy(schema.trades.entryDate);

	it("creates an account whose journal matches the Binance wallet", async () => {
		const result = await connect();
		expect(result).toMatchObject({
			trades: 3,
			accountEntries: 1,
			needsReview: 0,
			error: null,
		});
		const [btc, short, open] = await readTrades(result.portfolioId);
		expect(btc).toMatchObject({
			symbol: "BTCUSDT",
			side: TradeSide.Long,
			status: TradeStatus.Closed,
			brokerSource: "binance_api",
			notes: null,
		});
		// 10 + 60 profit, 4 fees and 0.5 funding.
		expect(Number(btc.netPnl)).toBeCloseTo(65.5, 8);
		expect(Number(btc.entryPrice)).toBe(101_000);
		expect(short).toMatchObject({ side: TradeSide.Short });
		expect(Number(short.netPnl)).toBe(-21);
		expect(open).toMatchObject({ status: TradeStatus.Open, netPnl: null });
		expect(await view()).toMatchObject({
			broker: Broker.Binance,
			externalAccountId: "FakeAlias",
			balanceDifference: "0.00",
			account: { balance: "1044", openPositions: 1, openCharges: "-0.5" },
		});
	});

	it("changes nothing when the same history syncs again", async () => {
		const { connectionId, portfolioId } = await connect();
		const before = await readTrades(portfolioId);
		expect(await sync(connectionId)).toMatchObject({
			trades: 0,
			accountEntries: 0,
			error: null,
		});
		expect(await readTrades(portfolioId)).toEqual(before);
	});

	const priceOf = (portfolioId: number, tradeId: number) =>
		broker.getOpenPosition({ data: { portfolioId, tradeId } });

	it("updates the price of an open trade at each sync, and not its journal record", async () => {
		const { connectionId, portfolioId } = await connect();
		const before = await readTrades(portfolioId);
		const openId = before[2].id;
		const first = await priceOf(portfolioId, openId);
		expect(first).toMatchObject({
			price: "3150.5",
			floatingResult: "25.25",
			gap: null,
			broker: Broker.Binance,
			connectionId,
		});

		account.marks.set("ETHUSDT", "3000");
		await sync(connectionId);
		const second = await priceOf(portfolioId, openId);
		expect(second).toMatchObject({ price: "3000", floatingResult: "-50" });
		expect(Date.parse(second?.readAt ?? "")).toBeGreaterThan(
			Date.parse(first?.readAt ?? ""),
		);
		expect(await readTrades(portfolioId)).toEqual(before);

		account.failure = { status: 503, code: -1000 };
		expect((await sync(connectionId)).error).toContain("did not answer");
		expect(await priceOf(portfolioId, openId)).toEqual(second);
	});

	it("keeps the floating result out of the results, the reviews and the exports", async () => {
		const { getTrades } = await import("@/server/getTrades");
		const { getAnalytics } = await import("@/server/getAnalytics");
		const { loadArchiveTables } = await import("@/db/journal-archive");
		const { loadAccountHistory } = await import("@/db/account-history");
		const { connectionId, portfolioId } = await connect();
		const readList = () => getTrades({ data: { portfolioId } });
		const read = async () => ({
			// The row of an open trade shows its floating result. No total has it.
			list: await readList().then(({ trades, ...totals }) => ({
				...totals,
				trades: trades.map((trade) => ({ ...trade, floatingResult: null })),
			})),
			analytics: await getAnalytics({ data: { portfolioId } }),
			history: await loadAccountHistory(session.userId, portfolioId),
			archive: await loadArchiveTables(session.userId),
		});
		const before = await read();
		const rows = (await readList()).trades;
		account.marks.set("ETHUSDT", "98765");
		await sync(connectionId);
		expect(await read()).toEqual(before);
		expect((await readList()).trades).not.toEqual(rows);
	});

	it("removes the price when the position closes", async () => {
		const { connectionId, portfolioId } = await connect();
		const openId = (await readTrades(portfolioId))[2].id;
		account.trade({
			at: ago(1),
			symbol: "ETHUSDT",
			quantity: -0.5,
			price: 3200,
		});
		await sync(connectionId);
		expect(await priceOf(portfolioId, openId)).toBeNull();
		expect(
			await db
				.select()
				.from(schema.brokerPositionPrices)
				.where(orm.eq(schema.brokerPositionPrices.connectionId, connectionId)),
		).toEqual([]);
	});

	it("syncs the trades when Binance returns no price", async () => {
		account.marks.set("ETHUSDT", null);
		const { portfolioId, trades, error } = await connect();
		expect({ trades, error }).toEqual({ trades: 3, error: null });
		const openId = (await readTrades(portfolioId))[2].id;
		expect(await priceOf(portfolioId, openId)).toMatchObject({
			price: null,
			floatingResult: null,
			gap: PriceGap.NotReturned,
		});
	});

	it("says why a trade has no result in the account currency or no connection", async () => {
		const { connectionId, portfolioId } = await connect();
		const openId = (await readTrades(portfolioId))[2].id;
		const setCurrency = (currency: string) =>
			db
				.update(schema.portfolios)
				.set({ currency })
				.where(orm.eq(schema.portfolios.id, portfolioId));
		await setCurrency("EUR");
		expect(await priceOf(portfolioId, openId)).toMatchObject({
			price: "3150.5",
			floatingResult: null,
			gap: PriceGap.OtherCurrency,
		});
		await setCurrency("USD");
		const owner = session.userId;
		session.userId = "another-user";
		expect(await priceOf(portfolioId, openId)).toBeNull();
		session.userId = owner;

		await broker.disconnectBroker({ data: { connectionId } });
		expect(await priceOf(portfolioId, openId)).toMatchObject({
			price: null,
			gap: PriceGap.Disconnected,
			connectionId: null,
		});
		await db
			.update(schema.trades)
			.set({ brokerSource: null })
			.where(orm.eq(schema.trades.id, openId));
		expect(await priceOf(portfolioId, openId)).toMatchObject({
			price: null,
			gap: PriceGap.Manual,
		});
	});

	it("follows one trade through an increase, a partial close and a reversal", async () => {
		const { connectionId, portfolioId } = await connect();
		const openId = (await readTrades(portfolioId))[2].id;
		const eth = { symbol: "ETHUSDT", fee: 0.5 };

		account.trade({ ...eth, at: ago(4), quantity: 0.5, price: 3200 });
		account.trade({ ...eth, at: ago(3), quantity: -0.4, price: 3300 });
		expect(await sync(connectionId)).toMatchObject({ trades: 1, error: null });
		const [, , grown, ...others] = await readTrades(portfolioId);
		expect(others).toEqual([]);
		expect(grown).toMatchObject({ id: openId, status: TradeStatus.Open });
		expect(Number(grown.quantity)).toBeCloseTo(0.6, 8);
		expect(Number(grown.entryPrice)).toBe(3150);
		expect((await view()).balanceDifference).toBe("0.00");

		account.trade({ ...eth, at: ago(1), quantity: -1, price: 3000 });
		expect(await sync(connectionId)).toMatchObject({ trades: 2, error: null });
		const [, , closed, reversed] = await readTrades(portfolioId);
		expect(closed).toMatchObject({ id: openId, status: TradeStatus.Closed });
		expect(Number(closed.quantity)).toBe(1);
		expect(reversed).toMatchObject({
			side: TradeSide.Short,
			status: TradeStatus.Open,
		});
		expect((await view()).balanceDifference).toBe("0.00");
	});

	it("puts a fee paid in BNB in the P&L and explains it in the balance check", async () => {
		account.trade({
			at: ago(30),
			symbol: "SOLUSDT",
			quantity: 1,
			price: 200,
			fee: 0.001,
			feeAsset: "BNB",
		});
		account.trade({ at: ago(29), symbol: "SOLUSDT", quantity: -1, price: 210 });
		const { portfolioId } = await connect();
		const sol = (await readTrades(portfolioId)).find(
			(trade) => trade.symbol === "SOLUSDT",
		);
		expect(Number(sol?.netPnl)).toBeCloseTo(9.5, 8);
		expect(await view()).toMatchObject({
			balanceDifference: "0.00",
			account: { balance: "1054" },
		});
		expect(Number((await view()).account?.outsideFees)).toBeCloseTo(-0.5, 8);
	});

	it("books the profit of a removed symbol and a delivery contract to the account", async () => {
		for (const symbol of ["OLDUSDT", "BTCUSDT_261225"]) {
			account.trade({ at: ago(30), symbol, quantity: 1, price: 10 });
			account.trade({ at: ago(29), symbol, quantity: -1, price: 12 });
		}
		account.delisted.add("OLDUSDT");
		expect(await connect()).toMatchObject({ trades: 3, accountEntries: 3 });
		expect((await view()).balanceDifference).toBe("0.00");
	});

	it("asks once for the entry time of a position that is older than the history", async () => {
		account.trade({
			at: ago(100 * 24),
			symbol: "XRPUSDT",
			quantity: 100,
			price: 2,
		});
		account.trade({ at: ago(20), symbol: "XRPUSDT", quantity: -100, price: 3 });
		const { connectionId, portfolioId, needsReview } = await connect();
		expect(needsReview).toBe(1);
		const [review] = (await view()).reviews;
		expect(await sync(connectionId)).toMatchObject({ needsReview: 1 });
		expect((await view()).reviews).toEqual([review]);

		const staged = await imports.getImportBatch({
			data: { batchId: review.id },
		});
		const [row] = staged.rows;
		const repaired = await imports.repairImportRow({
			data: {
				batchId: staged.id,
				revision: staged.revision,
				rowNumber: row.rowNumber,
				source: { ...row.source, opening_time_utc: "2026-08-01 08:00:00" },
			},
		});
		expect(repaired.rows[0]).toMatchObject({
			action: ImportAction.Insert,
			record: { brokerSource: "binance_api", entryPrice: "2" },
		});
		await imports.commitImport({
			data: {
				batchId: repaired.id,
				revision: repaired.revision,
				decisions: [],
			},
		});
		expect(await sync(connectionId)).toMatchObject({
			trades: 0,
			needsReview: 0,
			error: null,
		});
		expect(await view()).toMatchObject({
			reviews: [],
			balanceDifference: "0.00",
		});
		expect(await readTrades(portfolioId)).toHaveLength(4);
	});

	it("does not duplicate the journal after a disconnect and a reconnect", async () => {
		const { connectionId, portfolioId } = await connect();
		const before = await readTrades(portfolioId);
		await broker.disconnectBroker({ data: { connectionId } });
		expect(await connect(portfolioId)).toMatchObject({
			trades: 0,
			accountEntries: 0,
			needsReview: 0,
		});
		expect(await readTrades(portfolioId)).toEqual(before);
	});

	it("continues the open trade after a reconnect when its first fill is too old to read", async () => {
		const { connectionId, portfolioId } = await connect();
		const openId = (await readTrades(portfolioId))[2].id;
		await broker.disconnectBroker({ data: { connectionId } });
		for (const item of [...account.fills, ...account.income])
			item.time -= 100 * 24 * HOUR_MS;

		const again = await connect(portfolioId);
		expect(again).toMatchObject({ needsReview: 0, error: null });
		expect(await readTrades(portfolioId)).toHaveLength(3);

		account.trade({
			at: ago(1),
			symbol: "ETHUSDT",
			quantity: -0.5,
			price: 3200,
		});
		expect(await sync(again.connectionId)).toMatchObject({ trades: 1 });
		const all = await readTrades(portfolioId);
		expect(all).toHaveLength(3);
		expect(all.find((trade) => trade.id === openId)).toMatchObject({
			status: TradeStatus.Closed,
			netPnl: "50",
		});
	});

	it("refuses a key of another account, a second connection and another currency", async () => {
		const { connectionId } = await connect();
		await expect(connect()).rejects.toThrow("already has a connection");
		account.alias = "OtherAlias";
		await expect(
			broker.updateBrokerKey({ data: { ...KEY, connectionId } }),
		).rejects.toThrow("belongs to another Binance account");
		const [eur] = await db
			.insert(schema.portfolios)
			.values({ userId: session.userId, name: "Euro", currency: "EUR" })
			.returning();
		await expect(connect(eur.id)).rejects.toThrow("Choose an account in USD");
	});

	it("does not skip a gap when the last sync is older than the history", async () => {
		const { connectionId } = await connect();
		await db
			.update(schema.brokerConnections)
			.set({ syncedThrough: ago(95 * 24) })
			.where(orm.eq(schema.brokerConnections.id, connectionId));
		expect((await sync(connectionId)).error).toContain(
			"Binance deletes older history",
		);
	});
});
