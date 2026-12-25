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
import { ExecutionKind } from "@/lib/position";
import { TradeSide, TradeStatus } from "@/lib/trade";
import {
	CandleFix,
	CandlePrice,
	CandleSize,
	CandleStatus,
} from "@/lib/trade-candles";
import { checkTarget } from "../../scripts/db/target";
import {
	FAKE_BINANCE_KEY,
	FAKE_BINANCE_SECRET,
	type FakeBinance,
	sampleBinance,
	startFakeBinance,
} from "../../scripts/verify/fake-binance";
import {
	FAKE_API_KEY,
	FAKE_PRIVATE_KEY,
	type FakeAccount,
	sampleAccount,
	startFakeExness,
} from "../../scripts/verify/fake-exness";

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

const HOUR_MS = 60 * 60 * 1000;
const ago = (hours: number) => new Date(Date.now() - hours * HOUR_MS);

describe.skipIf(!verifyUrl)("trade candles on the seeded database", () => {
	let broker: typeof import("@/server/brokerActions");
	let candles: typeof import("@/server/candleActions");
	let db: typeof import("@/db").db;
	let schema: typeof import("@/db/schema");
	let orm: typeof import("drizzle-orm");
	let account: FakeAccount;
	let futures: FakeBinance;
	let exness: Awaited<ReturnType<typeof startFakeExness>>;
	let binance: Awaited<ReturnType<typeof startFakeBinance>>;
	const fetchSpy = vi.spyOn(globalThis, "fetch");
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
		candles = await import("@/server/candleActions");
	});
	beforeEach(async () => {
		account = sampleAccount();
		futures = sampleBinance();
		exness = await startFakeExness(account);
		binance = await startFakeBinance(futures);
		vi.stubEnv("EXNESS_API_URL", exness.url);
		vi.stubEnv("BINANCE_API_URL", binance.url);
		session.userId = await newUser();
	});
	afterEach(() => {
		exness.stop();
		binance.stop();
		vi.unstubAllEnvs();
	});
	// The browser suite runs next on the same database.
	afterAll(async () => {
		fetchSpy.mockRestore();
		if (users.length)
			await db.delete(schema.user).where(orm.inArray(schema.user.id, users));
	});

	async function newUser() {
		const id = `candles-${randomUUID()}`;
		await db.insert(schema.user).values({
			id,
			name: "Candle Fixture",
			email: `${id}@jottrade.test`,
			emailVerified: false,
		});
		users.push(id);
		return id;
	}
	const readTrades = (portfolioId: number) =>
		db
			.select()
			.from(schema.trades)
			.where(orm.eq(schema.trades.portfolioId, portfolioId))
			.orderBy(schema.trades.entryDate);
	async function connect(name: Broker = Broker.Exness) {
		const isExness = name === Broker.Exness;
		const { portfolioId, connectionId } = await broker.connectBroker({
			data: {
				broker: name,
				apiKey: isExness ? FAKE_API_KEY : FAKE_BINANCE_KEY,
				privateKey: isExness ? FAKE_PRIVATE_KEY : FAKE_BINANCE_SECRET,
				accountId: isExness ? account.id : "",
				portfolioId: null,
			},
		});
		fetchSpy.mockClear();
		return {
			portfolioId,
			connectionId,
			trades: await readTrades(portfolioId),
		};
	}
	/** Each request that left for a broker since the connection. */
	const requests = () =>
		fetchSpy.mock.calls.map(([input]) => new URL(String(input)));
	const read = (tradeId: number) =>
		candles.getTradeCandles({ data: { tradeId } });
	async function readChart(tradeId: number) {
		const answer = await read(tradeId);
		if (answer.status !== CandleStatus.Ready)
			throw new Error(`No candles: ${answer.status}`);
		return answer.chart;
	}
	const row = async (tradeId: number) =>
		(
			await db
				.select()
				.from(schema.tradeCandles)
				.where(orm.eq(schema.tradeCandles.tradeId, tradeId))
		)[0];
	const setRow = (
		tradeId: number,
		values: Partial<typeof schema.tradeCandles.$inferInsert>,
	) =>
		db
			.update(schema.tradeCandles)
			.set(values)
			.where(orm.eq(schema.tradeCandles.tradeId, tradeId));
	/** Ends the rest between two requests of one connection. */
	const endRest = (connectionId: number) =>
		db
			.update(schema.brokerConnections)
			.set({ candlesAfter: null })
			.where(orm.eq(schema.brokerConnections.id, connectionId));

	it("refuses the trade of another user before it reads a price", async () => {
		const { trades } = await connect();
		session.userId = await newUser();
		await expect(read(trades[0].id)).rejects.toThrow("Trade not found");
		session.userId = "";
		await expect(read(trades[0].id)).rejects.toThrow("Unauthorized");
		expect(requests()).toEqual([]);
		expect(await row(trades[0].id)).toBeUndefined();
	});

	it("reads the candles of a finished trade once, and returns no key", async () => {
		const { trades, connectionId } = await connect();
		const chart = await readChart(trades[0].id);
		expect(chart).toMatchObject({
			broker: Broker.Exness,
			size: CandleSize.ThreeMinutes,
			price: CandlePrice.Bid,
		});
		expect(chart.candles.length).toBeGreaterThan(80);
		expect(await row(trades[0].id)).toMatchObject({
			connectionId,
			expiresAt: null,
			claimedAt: null,
		});
		await endRest(connectionId);
		expect(await read(trades[0].id)).toEqual({
			status: CandleStatus.Ready,
			chart,
		});
		const sent = requests().filter((url) => url.pathname.endsWith("/candles"));
		expect(sent).toHaveLength(1);
		expect(sent[0].searchParams.get("instrument")).toBe("EURUSD");
		const text = JSON.stringify(chart);
		expect(text).not.toContain(FAKE_API_KEY);
		expect(text).not.toContain(account.id);
	});

	it("sends one request for two visits at the same time", async () => {
		const { trades } = await connect();
		account.candleDelayMs = 400;
		const answers = await Promise.all([
			read(trades[0].id),
			read(trades[0].id),
			read(trades[0].id),
		]);
		expect(answers.map(({ status }) => status).sort()).toEqual([
			CandleStatus.Ready,
			CandleStatus.Waiting,
			CandleStatus.Waiting,
		]);
		expect(
			requests().filter((url) => url.pathname.endsWith("/candles")),
		).toHaveLength(1);
		expect((await read(trades[0].id)).status).toBe(CandleStatus.Ready);
	});

	it("keeps a read that another visit started, until its lease ends", async () => {
		const { trades, connectionId } = await connect();
		await readChart(trades[0].id);
		await setRow(trades[0].id, { candles: null, claimedAt: new Date() });
		await endRest(connectionId);
		expect(await read(trades[0].id)).toEqual({ status: CandleStatus.Waiting });
		await setRow(trades[0].id, { claimedAt: new Date(Date.now() - 16_000) });
		await endRest(connectionId);
		expect((await read(trades[0].id)).status).toBe(CandleStatus.Ready);
	});

	it("does not keep the candles of an open trade as final", async () => {
		const { trades, connectionId } = await connect();
		const open = trades[2];
		expect(open.status).toBe(TradeStatus.Open);
		const first = await readChart(open.id);
		expect(first.to).toBe(first.readAt);
		const expiresAt = (await row(open.id)).expiresAt?.getTime() ?? 0;
		expect(expiresAt).toBeGreaterThan(Date.now());
		expect(expiresAt).toBeLessThanOrEqual(Date.now() + 15 * 60_000);
		await setRow(open.id, { expiresAt: ago(1) });
		await endRest(connectionId);
		expect((await readChart(open.id)).readAt).toBeGreaterThan(first.readAt);
	});

	it("asks for the ask price of a short, and remembers for a day that there are no candles", async () => {
		const { trades, connectionId } = await connect();
		const short = trades[1];
		expect(short.side).toBe(TradeSide.Short);
		// The fake does not know XAUUSD.
		expect(await read(short.id)).toEqual({
			status: CandleStatus.None,
			fix: null,
		});
		expect(requests().at(-1)?.searchParams.get("price_type")).toBe("ask");
		const stored = await row(short.id);
		expect(stored.candles).toEqual([]);
		expect(stored.expiresAt?.getTime()).toBeGreaterThan(
			Date.now() + 23 * HOUR_MS,
		);
		const sent = requests().length;
		await endRest(connectionId);
		await read(short.id);
		expect(requests()).toHaveLength(sent);

		const { bid } = account.paths.EURUSD;
		account.paths.XAUUSD = { bid, spread: 0.2 };
		await setRow(short.id, { expiresAt: ago(1) });
		await endRest(connectionId);
		expect((await readChart(short.id)).price).toBe(CandlePrice.Ask);
	});

	it("lets the source rest after a failure, and other charts wait for it", async () => {
		const { trades, connectionId } = await connect();
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		account.candleFailure = { status: 503, name: "INTERNAL" };
		expect(await read(trades[0].id)).toEqual({ status: CandleStatus.Failed });
		const sent = requests().length;
		expect((await read(trades[2].id)).status).toBe(CandleStatus.Waiting);
		expect(requests()).toHaveLength(sent);
		expect(log.mock.calls).toEqual([
			[
				`Candle read failed: EXNESS connection ${connectionId}, 3-minute candles`,
				"/v1/market-data/accounts/:id/candles: HTTP 503 INTERNAL",
			],
		]);
		log.mockRestore();
		account.candleFailure = undefined;
		await endRest(connectionId);
		expect((await read(trades[0].id)).status).toBe(CandleStatus.Ready);
	});

	it("sends no candle request for a minute after a rate limit, and the sync still works", async () => {
		const { trades, connectionId } = await connect();
		account.candleFailure = { status: 429, name: "REQUEST_RATE_LIMIT" };
		expect((await read(trades[0].id)).status).toBe(CandleStatus.Failed);
		const [{ candlesAfter }] = await db
			.select()
			.from(schema.brokerConnections)
			.where(orm.eq(schema.brokerConnections.id, connectionId));
		expect(candlesAfter?.getTime()).toBeGreaterThan(Date.now() + 50_000);
		account.candleFailure = undefined;
		expect((await read(trades[0].id)).status).toBe(CandleStatus.Failed);
		expect(await broker.syncBroker({ data: { connectionId } })).toMatchObject({
			error: null,
		});
	});

	it("keeps the rest after a rate limit when a read that started before it fails", async () => {
		const { trades, connectionId } = await connect();
		account.candleFailure = { status: 503, name: "INTERNAL" };
		account.candleDelayMs = 2000;
		const slowRead = read(trades[0].id);
		await vi.waitFor(
			() =>
				expect(
					requests().some((url) => url.pathname.endsWith("/candles")),
				).toBe(true),
			4000,
		);
		account.candleFailure = { status: 429, name: "REQUEST_RATE_LIMIT" };
		account.candleDelayMs = 0;
		await endRest(connectionId);
		await read(trades[2].id);
		await slowRead;
		const [{ candlesAfter }] = await db
			.select()
			.from(schema.brokerConnections)
			.where(orm.eq(schema.brokerConnections.id, connectionId));
		expect(candlesAfter?.getTime()).toBeGreaterThan(Date.now() + 50_000);
	});

	it("shows the old candles when a new read fails", async () => {
		const { trades, connectionId } = await connect();
		const open = trades[2];
		const first = await readChart(open.id);
		await setRow(open.id, { expiresAt: ago(1) });
		await endRest(connectionId);
		account.candleFailure = { status: 503, name: "INTERNAL" };
		expect(await readChart(open.id)).toMatchObject({
			readAt: first.readAt,
			candles: first.candles,
		});
	});

	it("keeps the old candles when Exness has no quotes for a moment", async () => {
		const { trades, connectionId } = await connect();
		const open = trades[2];
		const first = await readChart(open.id);
		await setRow(open.id, { expiresAt: ago(1) });
		await endRest(connectionId);
		account.candleFailure = { status: 503, name: "MARKET_NO_QUOTES" };
		const old = { readAt: first.readAt, candles: first.candles };
		expect(await readChart(open.id)).toMatchObject(old);
		const stored = await row(open.id);
		expect(stored.candles).toEqual(first.candles);
		expect(stored.claimedAt).toBeNull();
		expect(stored.expiresAt?.getTime()).toBeGreaterThan(Date.now());
		const sent = requests().length;
		await endRest(connectionId);
		expect(await readChart(open.id)).toMatchObject(old);
		expect(requests()).toHaveLength(sent);
	});

	it("reads the candles again when they belong to other values of the trade", async () => {
		const { trades, connectionId } = await connect();
		const first = await readChart(trades[0].id);
		await setRow(trades[0].id, { request: "EURUSD:bid:other" });
		await endRest(connectionId);
		const second = await readChart(trades[0].id);
		expect(second.readAt).toBeGreaterThan(first.readAt);
	});

	it("uses no source for a trade that the trader edited", async () => {
		const { trades } = await connect();
		const [{ id, entryDate, ...trade }] = trades;
		const edits = {
			entryPrice: { entryPrice: "1.1040" },
			exitPrice: { exitPrice: "1.1051" },
			exitDate: { exitDate: ago(66) },
		};
		for (const [name, change] of Object.entries(edits)) {
			await db
				.update(schema.trades)
				.set({ ...trade, ...change })
				.where(orm.eq(schema.trades.id, id));
			expect(await read(id), name).toEqual({
				status: CandleStatus.None,
				fix: null,
			});
		}
		expect(requests()).toEqual([]);
		// The edit form has no seconds, so the chart takes the times of the broker.
		const moved = (date: Date | null) => new Date(Number(date) + 40_000);
		await db
			.update(schema.trades)
			.set({
				...trade,
				entryDate: moved(entryDate),
				exitDate: moved(trade.exitDate),
			})
			.where(orm.eq(schema.trades.id, id));
		expect((await readChart(id)).fills.map((fill) => fill.at)).toEqual(
			[entryDate, trade.exitDate].map((date) => date?.toISOString()),
		);
	});

	it("uses no source for a trade that its connection did not make", async () => {
		const { trades } = await connect();
		const { id, ...values } = trades[0];
		const none = { status: CandleStatus.None, fix: null };
		const variants = {
			byHand: { brokerSource: null, brokerTicket: null },
			otherSymbol: { brokerTicket: "9001", symbol: "GBPUSD" },
			otherBroker: { brokerSource: "binance_api", brokerTicket: "9001" },
		};
		// One ticket can be in an account only once.
		await db.delete(schema.trades).where(orm.eq(schema.trades.id, id));
		for (const [name, change] of Object.entries(variants)) {
			const [copy] = await db
				.insert(schema.trades)
				.values({ ...values, clientDraftId: null, ...change })
				.returning({ id: schema.trades.id });
			expect(await read(copy.id), name).toEqual(none);
			await db.delete(schema.trades).where(orm.eq(schema.trades.id, copy.id));
		}
		expect(requests()).toEqual([]);
	});

	it("offers a new connection after a disconnect, and keeps no candles", async () => {
		const { trades, connectionId } = await connect();
		await readChart(trades[0].id);
		await broker.disconnectBroker({ data: { connectionId } });
		expect(await row(trades[0].id)).toBeUndefined();
		expect(await read(trades[0].id)).toEqual({
			status: CandleStatus.None,
			fix: { kind: CandleFix.Reconnect, broker: Broker.Exness },
		});
	});

	it("says that the key is the problem when Exness refuses it", async () => {
		const { trades } = await connect();
		account.failure = { status: 401, name: "AUTH_INVALID_API_KEY" };
		expect(await read(trades[0].id)).toEqual({
			status: CandleStatus.None,
			fix: { kind: CandleFix.NewKey, broker: Broker.Exness },
		});
	});

	it("deletes the candles with the trade, the account and the user", async () => {
		const { deleteTrade } = await import("@/server/tradeActions");
		const { trades, connectionId, portfolioId } = await connect();
		await readChart(trades[0].id);
		await endRest(connectionId);
		await readChart(trades[2].id);
		await deleteTrade({ data: { id: trades[0].id } });
		expect(await row(trades[0].id)).toBeUndefined();
		expect(await row(trades[2].id)).toBeDefined();
		await db
			.delete(schema.portfolios)
			.where(orm.eq(schema.portfolios.id, portfolioId));
		expect(await row(trades[2].id)).toBeUndefined();

		const other = await connect();
		await readChart(other.trades[0].id);
		await db.delete(schema.user).where(orm.eq(schema.user.id, session.userId));
		expect(await row(other.trades[0].id)).toBeUndefined();
	});

	it("changes no trade, no result and no export", async () => {
		const { getAnalytics } = await import("@/server/getAnalytics");
		const { loadArchiveTables } = await import("@/db/journal-archive");
		const { trades, portfolioId } = await connect();
		const state = async () => ({
			trades: await readTrades(portfolioId),
			analytics: await getAnalytics({ data: { portfolioId } }),
			archive: await loadArchiveTables(session.userId),
		});
		const before = await state();
		await readChart(trades[0].id);
		expect(await state()).toEqual(before);
	});

	it("draws each fill of a Binance position, and sends no key for the prices", async () => {
		const { trades } = await connect(Broker.Binance);
		const chart = await readChart(trades[0].id);
		expect(chart).toMatchObject({
			broker: Broker.Binance,
			price: CandlePrice.Last,
		});
		expect(chart.fills.map(({ kind, price }) => [kind, Number(price)])).toEqual(
			[
				[ExecutionKind.Entry, 100_000],
				[ExecutionKind.Entry, 102_000],
				[ExecutionKind.Exit, 103_000],
				[ExecutionKind.Exit, 105_000],
			],
		);
		const [url] = requests();
		expect(url.pathname).toBe("/fapi/v1/klines");
		expect(url.searchParams.has("signature")).toBe(false);
		const [, init] = fetchSpy.mock.calls[0];
		expect(new Headers(init?.headers).has("X-MBX-APIKEY")).toBe(false);
	});

	it("shows no candles for a Binance position whose first fills are missing", async () => {
		const { trades, connectionId } = await connect(Broker.Binance);
		const [first, ...others] = await db
			.select()
			.from(schema.brokerDeals)
			.where(
				orm.and(
					orm.eq(schema.brokerDeals.connectionId, connectionId),
					orm.eq(schema.brokerDeals.positionId, "BTCUSDT"),
				),
			)
			.orderBy(schema.brokerDeals.id)
			.then((rows) =>
				rows.filter((one) => (one.deal as { type: string }).type === "fill"),
			);
		expect(others).toHaveLength(3);
		await db
			.update(schema.brokerDeals)
			.set({ deal: { ...first.deal, price: null, type: "start" } as never })
			.where(orm.eq(schema.brokerDeals.id, first.id));
		await db
			.update(schema.trades)
			.set({ brokerTicket: first.dealId })
			.where(orm.eq(schema.trades.id, trades[0].id));
		expect(await read(trades[0].id)).toEqual({
			status: CandleStatus.None,
			fix: null,
		});
		expect(requests()).toEqual([]);
	});
});
