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
import { AccountEntryKind } from "@/lib/account-entry";
import { Broker } from "@/lib/broker";
import { BrokerConnectionStatus } from "@/lib/broker-connection";
import { ImportAction, ImportKind } from "@/lib/import-batch";
import { PriceGap } from "@/lib/open-position";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { checkTarget } from "../../scripts/db/target";
import {
	FAKE_API_KEY,
	FAKE_PRIVATE_KEY,
	type FakeAccount,
	sampleAccount,
	startFakeExness,
} from "../../scripts/verify/fake-exness";

// Runs in `npm run verify` on the seeded database, as positions.integration.test.ts.
const verifyUrl = process.env.VERIFY_DATABASE_URL;

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({
	requireUserId: async () => {
		if (!session.userId) throw new Error("Unauthorized");
		return session.userId;
	},
}));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));
vi.mock("@/broker/broker-error", () => import("./broker-error-mock"));

const KEY = { apiKey: FAKE_API_KEY, privateKey: FAKE_PRIVATE_KEY };
const HOUR_MS = 60 * 60 * 1000;
const ago = (hours: number) => new Date(Date.now() - hours * HOUR_MS);
const csvTime = (date: Date) =>
	date.toISOString().slice(0, 19).replace("T", " ");

describe.skipIf(!verifyUrl)("Exness sync on the seeded database", () => {
	let broker: typeof import("@/server/brokerActions");
	let imports: typeof import("@/server/importActions");
	let scheduled: typeof import("@/broker/scheduled-sync");
	let db: typeof import("@/db").db;
	let schema: typeof import("@/db/schema");
	let orm: typeof import("drizzle-orm");
	let account: FakeAccount;
	let exness: Awaited<ReturnType<typeof startFakeExness>>;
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
		scheduled = await import("@/broker/scheduled-sync");
	});
	beforeEach(async () => {
		account = sampleAccount();
		exness = await startFakeExness(account);
		vi.stubEnv("EXNESS_API_URL", exness.url);
		session.userId = await newUser();
	});
	afterEach(() => {
		exness.stop();
		vi.unstubAllEnvs();
	});
	// The browser suite runs next on the same database.
	afterAll(async () => {
		if (users.length)
			await db.delete(schema.user).where(orm.inArray(schema.user.id, users));
	});

	async function newUser() {
		const id = `broker-${randomUUID()}`;
		await db.insert(schema.user).values({
			id,
			name: "Broker Fixture",
			email: `${id}@jottrade.test`,
			emailVerified: false,
		});
		users.push(id);
		return id;
	}
	async function newPortfolio(currency = "USD") {
		const [created] = await db
			.insert(schema.portfolios)
			.values({ userId: session.userId, name: "Linked", currency })
			.returning();
		return created.id;
	}
	const connect = (portfolioId: number | null = null) =>
		broker.connectBroker({
			data: {
				broker: Broker.Exness,
				...KEY,
				accountId: account.id,
				portfolioId,
			},
		});
	const sync = (connectionId: number) =>
		broker.syncBroker({ data: { connectionId } });
	const view = async () => (await broker.getBrokerConnections())[0];
	const readTrades = (portfolioId: number) =>
		db
			.select()
			.from(schema.trades)
			.where(orm.eq(schema.trades.portfolioId, portfolioId))
			.orderBy(schema.trades.entryDate, schema.trades.exitDate);
	/** Adds a deal that closes a part of position 9003. */
	function closeOpenPosition(
		id: string,
		hoursAgo: number,
		volume: string,
		profit: string,
		rest: string | null,
	) {
		account.deals.push({
			id,
			time: ago(hoursAgo),
			type: "close",
			position: "9003",
			direction: "sell",
			symbol: "EURUSD",
			volume,
			price: "1.1030",
			profit,
		});
		account.balance = (Number(account.balance) + Number(profit)).toFixed(2);
		account.positions = rest
			? account.positions.map((position) => ({ ...position, volume: rest }))
			: [];
	}

	it("creates an account with the trades, deposits and account figures", async () => {
		const result = await connect();
		expect(result).toMatchObject({
			trades: 3,
			accountEntries: 1,
			needsReview: 0,
			error: null,
		});

		const [tp, gold, open] = await readTrades(result.portfolioId);
		expect(tp).toMatchObject({
			symbol: "EURUSD",
			side: TradeSide.Long,
			status: TradeStatus.Closed,
			brokerTicket: "9001",
		});
		expect(Number(tp.netPnl)).toBe(50);
		expect(Number(tp.initialRiskAmount)).toBeCloseTo(50, 6);
		expect(tp.initialRiskSnapshot).toMatchObject({ captureSource: "BROKER" });
		expect(gold).toMatchObject({
			side: TradeSide.Short,
			initialRiskSnapshot: null,
		});
		expect(open).toMatchObject({ status: TradeStatus.Open, netPnl: null });

		const connection = await view();
		expect(connection).toMatchObject({
			portfolioName: "Fake Standard",
			status: BrokerConnectionStatus.Active,
			balanceDifference: "0.00",
			account: { balance: "1042.50", openPositions: 1, leverage: "200" },
		});
		const text = JSON.stringify(connection);
		expect(text).not.toContain(FAKE_PRIVATE_KEY);
		expect(text).not.toContain(FAKE_API_KEY);
	});

	/** Opens position 9004, which sells 0.1 lots of a symbol. */
	function sell(symbol: string, price: string) {
		account.positions.push({
			id: "9004",
			direction: "sell",
			symbol,
			volume: "0.1",
			price,
			time: ago(1),
		});
	}
	/** A partial close leaves a closed and an open trade with the same ticket. */
	async function readPosition(portfolioId: number, ticket: string) {
		const trade = (await readTrades(portfolioId))
			.filter((item) => item.brokerTicket === ticket)
			.at(-1);
		if (!trade) throw new Error(`No trade ${ticket}`);
		const position = await broker.getOpenPosition({
			data: { portfolioId, tradeId: trade.id },
		});
		if (!position) throw new Error(`Trade ${ticket} is not open`);
		return position;
	}

	it("uses the bid for a long, the ask for a short, and the time of the candle", async () => {
		const time = new Date("2026-12-18T21:58:00.000Z");
		account.quotes.EURUSD = { bid: 1.103, ask: 1.1032, time };
		sell("EURUSD", "1.1040");
		const { portfolioId } = await connect();
		const long = await readPosition(portfolioId, "9003");
		expect(long).toMatchObject({
			gap: null,
			readAt: time.toISOString(),
			broker: Broker.Exness,
		});
		expect(Number(long.price)).toBeCloseTo(1.103, 6);
		expect(Number(long.floatingResult)).toBe(20);
		const short = await readPosition(portfolioId, "9004");
		expect(Number(short.price)).toBeCloseTo(1.1032, 6);
		expect(Number(short.floatingResult)).toBe(8);
	});

	it("shows a price without a result for an instrument in another currency", async () => {
		account.contracts.USDJPY = { size: "100000", quote: "JPY" };
		account.quotes.USDJPY = { bid: 155.1, ask: 155.12 };
		sell("USDJPY", "155.50");
		const { portfolioId } = await connect();
		const position = await readPosition(portfolioId, "9004");
		expect(Number(position.price)).toBeCloseTo(155.12, 6);
		expect(position).toMatchObject({
			floatingResult: null,
			gap: PriceGap.OtherQuote,
		});
	});

	it("shows a price without a result when the contract is unknown", async () => {
		account.quotes.GBPUSD = { bid: 1.25, ask: 1.2502 };
		sell("GBPUSD", "1.2600");
		const { portfolioId } = await connect();
		const position = await readPosition(portfolioId, "9004");
		expect(Number(position.price)).toBeCloseTo(1.2502, 6);
		expect(position).toMatchObject({
			floatingResult: null,
			gap: PriceGap.NoResult,
		});
	});

	it.each([
		["limits", { status: 429, name: "REQUEST_RATE_LIMIT" }],
		["fails", { status: 503, name: "UNAVAILABLE" }],
		["does not know", { status: 404, name: "MARKET_NO_QUOTES" }],
		["returns nothing for", undefined],
	])(
		"syncs without the old result when Exness %s the candle request",
		async (_, failure) => {
			const { connectionId, portfolioId } = await connect();
			expect(
				Number((await readPosition(portfolioId, "9003")).floatingResult),
			).toBe(20);
			account.candleFailure = failure;
			account.quotes = {};
			closeOpenPosition("7", 0.5, "0.1", "10.00", "0.1");
			expect(await sync(connectionId)).toMatchObject({ error: null });
			expect(await view()).toMatchObject({
				status: BrokerConnectionStatus.Active,
				balanceDifference: "0.00",
			});
			expect(await readPosition(portfolioId, "9003")).toMatchObject({
				price: null,
				floatingResult: null,
				gap: PriceGap.NotReturned,
			});
		},
	);

	it("keeps no price for a closed Exness trade", async () => {
		const { connectionId, portfolioId } = await connect();
		closeOpenPosition("7", 0.5, "0.2", "20.00", null);
		await sync(connectionId);
		await expect(readPosition(portfolioId, "9003")).rejects.toThrow(
			"is not open",
		);
		expect(
			await db
				.select()
				.from(schema.brokerPositionPrices)
				.where(orm.eq(schema.brokerPositionPrices.connectionId, connectionId)),
		).toEqual([]);
	});

	it("changes nothing when the same history syncs again", async () => {
		const { connectionId, portfolioId } = await connect();
		const before = await readTrades(portfolioId);

		const again = await sync(connectionId);

		expect(again).toMatchObject({ trades: 0, accountEntries: 0, error: null });
		expect(await readTrades(portfolioId)).toEqual(before);
	});

	// Each sync waits between its history requests, so this test needs almost 5 seconds.
	it("follows an open position through a partial close, a swap and the final close", async () => {
		const { connectionId, portfolioId } = await connect();
		const openId = (await readTrades(portfolioId))[2].id;

		closeOpenPosition("7", 3, "0.1", "10", "0.1");
		await sync(connectionId);
		const partial = (await readTrades(portfolioId)).slice(2);
		expect(partial).toHaveLength(2);
		expect(partial.find((trade) => trade.id === openId)).toMatchObject({
			status: TradeStatus.Open,
		});
		expect((await view()).balanceDifference).toBe("0.00");

		account.deals.push({
			id: "8",
			time: ago(2),
			type: "swap_fee",
			position: "9003",
			symbol: "EURUSD",
			profit: "-1.25",
		});
		account.balance = (Number(account.balance) - 1.25).toFixed(2);
		await sync(connectionId);
		expect(await view()).toMatchObject({
			balanceDifference: "0.00",
			account: { openCharges: "-1.25" },
		});

		closeOpenPosition("9", 1, "0.1", "12", null);
		await sync(connectionId);
		const all = await readTrades(portfolioId);
		const closed = all.find((trade) => trade.id === openId);
		expect(all).toHaveLength(4);
		expect(closed).toMatchObject({ status: TradeStatus.Closed });
		expect(Number(closed?.netPnl)).toBe(10.75);
		expect((await view()).balanceDifference).toBe("0.00");
	}, 15_000);

	it("does not lose a swap that Exness records after the close was synced", async () => {
		const { connectionId } = await connect();
		closeOpenPosition("7", 1, "0.2", "20", null);
		await sync(connectionId);

		account.deals.push({
			id: "8",
			time: ago(2),
			type: "swap_fee",
			position: "9003",
			symbol: "EURUSD",
			profit: "-1.25",
		});
		account.balance = (Number(account.balance) - 1.25).toFixed(2);

		expect(await sync(connectionId)).toMatchObject({
			trades: 0,
			accountEntries: 1,
		});
		expect(await sync(connectionId)).toMatchObject({ accountEntries: 0 });
		expect((await view()).balanceDifference).toBe("0.00");
	});

	it("adopts trades from an earlier CSV import and does not add them again", async () => {
		const portfolioId = await newPortfolio();
		const [open, close] = [account.deals[1], account.deals[2]];
		const staged = await imports.stageImport({
			data: {
				portfolioId,
				kind: ImportKind.Trades,
				fileName: "exness.csv",
				sourceCurrency: "USD",
				csv: `ticket,symbol,type,lots,opening_time_utc,closing_time_utc,opening_price,closing_price,profit,commission,swap\n9001,EURUSD,buy,0.10,${csvTime(open.time)},${csvTime(close.time)},1.1000,1.1050,50.00,0,0`,
			},
		});
		await imports.commitImport({
			data: { batchId: staged.id, revision: staged.revision, decisions: [] },
		});
		const [imported] = await readTrades(portfolioId);

		expect(await connect(portfolioId)).toMatchObject({ needsReview: 0 });

		const trades = await readTrades(portfolioId);
		expect(trades.filter((trade) => trade.brokerTicket === "9001")).toEqual([
			expect.objectContaining({ id: imported.id }),
		]);
		expect(trades).toHaveLength(3);
		expect((await view()).balanceDifference).toBe("0.00");
	});

	it("asks once about a deposit that the user already recorded", async () => {
		const portfolioId = await newPortfolio();
		await db.insert(schema.cashFlows).values({
			userId: session.userId,
			portfolioId,
			amount: "1000",
			kind: AccountEntryKind.Deposit,
			occurredAt: ago(100),
		});
		const { connectionId, needsReview } = await connect(portfolioId);
		expect(needsReview).toBe(1);
		const [review] = (await view()).reviews;

		await sync(connectionId);
		expect((await view()).reviews).toEqual([review]);

		const batch = await imports.getImportBatch({
			data: { batchId: review.id },
		});
		await imports.commitImport({
			data: {
				batchId: batch.id,
				revision: batch.revision,
				decisions: [
					{ rowNumber: batch.rows[0].rowNumber, action: ImportAction.Exclude },
				],
			},
		});
		expect(await sync(connectionId)).toMatchObject({
			accountEntries: 0,
			needsReview: 0,
		});
		expect(await view()).toMatchObject({
			reviews: [],
			balanceDifference: "0.00",
		});
	});

	it("does not bring back a sync that the user undid", async () => {
		const { connectionId, portfolioId } = await connect();
		const history = await imports.getImportHistory({ data: { portfolioId } });
		const batch = history.find((item) => item.kind === ImportKind.Adjustments);
		await imports.undoImportBatch({ data: { batchId: batch?.id ?? "" } });

		expect(await sync(connectionId)).toMatchObject({ accountEntries: 0 });
		expect((await view()).balanceDifference).toBe("1000.00");
	});

	it("stops for a rejected key and starts again with a new one", async () => {
		const { connectionId } = await connect();
		account.failure = { status: 401, name: "AUTH_INVALID_API_KEY" };

		const failed = await sync(connectionId);
		expect(failed.error).toContain("does not accept this API key");
		expect(await view()).toMatchObject({
			status: BrokerConnectionStatus.KeyRejected,
			lastError: failed.error,
			account: { balance: "1042.50" },
		});
		await expect(
			broker.updateBrokerKey({ data: { ...KEY, connectionId } }),
		).rejects.toThrow("does not accept this API key");

		account.failure = undefined;
		await broker.updateBrokerKey({ data: { ...KEY, connectionId } });
		expect(await view()).toMatchObject({
			status: BrokerConnectionStatus.Active,
			lastError: null,
		});
	});

	it("saves nothing when the key does not work or the currency is different", async () => {
		const eur = await newPortfolio("EUR");
		await expect(connect(eur)).rejects.toThrow("Choose an account in USD");
		account.failure = { status: 403, name: "AUTH_PERMISSION_DENIED" };
		await expect(connect()).rejects.toThrow("no access to this account");
		expect(await broker.getBrokerConnections()).toEqual([]);
	});

	it("keeps the journal after a disconnect and does not duplicate it after a reconnect", async () => {
		const { connectionId, portfolioId } = await connect();
		const before = await readTrades(portfolioId);
		await broker.disconnectBroker({ data: { connectionId } });
		expect(await broker.getBrokerConnections()).toEqual([]);
		expect(await readTrades(portfolioId)).toEqual(before);

		expect(await connect(portfolioId)).toMatchObject({
			trades: 0,
			accountEntries: 0,
			needsReview: 0,
		});
		expect(await readTrades(portfolioId)).toEqual(before);
	});

	it("refuses a second connection of one Exness account", async () => {
		await connect();
		await expect(connect()).rejects.toThrow("already has a connection");
	});

	it("runs one sync of an account at a time", async () => {
		const { connectionId } = await connect();
		const results = await Promise.all([sync(connectionId), sync(connectionId)]);
		expect(results.map((result) => result.error).sort()).toEqual([
			"A sync of this account already runs.",
			null,
		]);
	});

	it("gives another user no access to a connection", async () => {
		const { connectionId, portfolioId } = await connect();
		session.userId = await newUser();

		expect(await broker.getBrokerConnections()).toEqual([]);
		expect(await broker.syncStaleBrokers()).toEqual([]);
		await expect(sync(connectionId)).rejects.toThrow("Connection not found");
		await expect(
			broker.updateBrokerKey({ data: { ...KEY, connectionId } }),
		).rejects.toThrow("Connection not found");
		await expect(
			broker.disconnectBroker({ data: { connectionId } }),
		).rejects.toThrow("Connection not found");
		await expect(connect(portfolioId)).rejects.toThrow("Account not found");
	});

	it("syncs old connections from the cron job, only with its secret", async () => {
		const { connectionId, portfolioId } = await connect();
		const request = (token: string) =>
			new Request("http://localhost/api/cron/broker-sync", {
				headers: { authorization: `Bearer ${token}` },
			});
		vi.stubEnv("CRON_SECRET", "");
		expect(scheduled.isCronRequest(request(""))).toBe(false);
		vi.stubEnv("CRON_SECRET", "cron-secret");
		expect(scheduled.isCronRequest(request("wrong"))).toBe(false);
		expect(scheduled.isCronRequest(request("cron-secret"))).toBe(true);

		closeOpenPosition("7", 1, "0.2", "20", null);
		await db
			.update(schema.brokerConnections)
			.set({ lastSyncedAt: ago(24) })
			.where(orm.eq(schema.brokerConnections.id, connectionId));
		await scheduled.syncAllStale();
		const statuses = (await readTrades(portfolioId)).map((item) => item.status);
		expect(statuses).toEqual(Array(3).fill(TradeStatus.Closed));
	});
});
