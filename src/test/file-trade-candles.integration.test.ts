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
import { CandleFix, CandleStatus } from "@/lib/trade-candles";
import { checkTarget } from "../../scripts/db/target";
import {
	FAKE_API_KEY,
	FAKE_PRIVATE_KEY,
	type FakeAccount,
	sampleAccount,
	startFakeExness,
} from "../../scripts/verify/fake-exness";

// Runs in `npm run verify` on the seeded database, as trade-candles.integration.test.ts.
const verifyUrl = process.env.VERIFY_DATABASE_URL;

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({
	requireUserId: async () => {
		if (!session.userId) throw new Error("Unauthorized");
		return session.userId;
	},
}));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

describe.skipIf(!verifyUrl)("the candles of a trade from a file", () => {
	let broker: typeof import("@/server/brokerActions");
	let candles: typeof import("@/server/candleActions");
	let db: typeof import("@/db").db;
	let schema: typeof import("@/db/schema");
	let orm: typeof import("drizzle-orm");
	let account: FakeAccount;
	let exness: Awaited<ReturnType<typeof startFakeExness>>;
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
		exness = await startFakeExness(account);
		vi.stubEnv("EXNESS_API_URL", exness.url);
		session.userId = await newUser();
	});
	afterEach(() => {
		exness.stop();
		vi.unstubAllEnvs();
	});
	afterAll(async () => {
		fetchSpy.mockRestore();
		if (users.length)
			await db.delete(schema.user).where(orm.inArray(schema.user.id, users));
	});

	async function newUser() {
		const id = `file-candles-${randomUUID()}`;
		await db.insert(schema.user).values({
			id,
			name: "Candle Fixture",
			email: `${id}@jottrade.test`,
			emailVerified: false,
		});
		users.push(id);
		return id;
	}
	/** Connects an account, and gives its first trade. */
	async function connect() {
		const { portfolioId } = await broker.connectBroker({
			data: {
				broker: Broker.Exness,
				apiKey: FAKE_API_KEY,
				privateKey: FAKE_PRIVATE_KEY,
				accountId: account.id,
				portfolioId: null,
			},
		});
		fetchSpy.mockClear();
		const [trade] = await db
			.select()
			.from(schema.trades)
			.where(orm.eq(schema.trades.portfolioId, portfolioId))
			.orderBy(schema.trades.entryDate);
		return trade;
	}
	/** Moves a synced trade to an account without a connection, as an Exness file recorded it. */
	async function moveToFileAccount(
		tradeId: number,
		change: Partial<typeof schema.trades.$inferInsert> = {},
		userId = session.userId,
	) {
		const [{ id: portfolioId }] = await db
			.insert(schema.portfolios)
			.values({ userId, name: "File account" })
			.returning({ id: schema.portfolios.id });
		await db
			.update(schema.trades)
			.set({
				userId,
				portfolioId,
				brokerSource: "exness",
				brokerTicket: "2216678589",
				...change,
			})
			.where(orm.eq(schema.trades.id, tradeId));
	}
	const read = (tradeId: number) =>
		candles.getTradeCandles({ data: { tradeId } });
	const askedInstruments = () =>
		fetchSpy.mock.calls
			.map(([input]) => new URL(String(input)))
			.filter((url) => url.pathname.endsWith("/candles"))
			.map((url) => url.searchParams.get("instrument"));

	it("uses the prices of another Exness account of the same trader", async () => {
		const { id } = await connect();
		// This account type has no suffix, and the file is from one that has.
		await moveToFileAccount(id, { symbol: "EURUSDM" });
		const answer = await read(id);
		if (answer.status !== CandleStatus.Ready) throw new Error("No candles");
		expect(answer.chart.fills.map(({ price }) => Number(price))).toEqual([
			1.1, 1.105,
		]);
		expect(askedInstruments()).toEqual(["EURUSD"]);
	});

	it("finds an instrument with a suffix in the ledger and at Exness", async () => {
		account.paths.EURUSDm = account.paths.EURUSD;
		delete account.paths.EURUSD;
		account.contracts.EURUSDm = account.contracts.EURUSD;
		for (const one of [...account.deals, ...account.positions])
			if (one.symbol === "EURUSD") one.symbol = "EURUSDm";
		const { id, symbol } = await connect();
		expect(symbol).toBe("EURUSDM");
		expect((await read(id)).status).toBe(CandleStatus.Ready);
		expect(askedInstruments()).toEqual(["EURUSDm"]);
	});

	it("shows no prices that do not agree with the fills", async () => {
		const { id } = await connect();
		await moveToFileAccount(id, { entryPrice: "1.2000" });
		expect(await read(id)).toEqual({ status: CandleStatus.None, fix: null });
	});

	it("does not use the connection of another user", async () => {
		const { id } = await connect();
		const other = await newUser();
		await moveToFileAccount(id, {}, other);
		session.userId = other;
		expect(await read(id)).toEqual({
			status: CandleStatus.None,
			fix: { kind: CandleFix.Reconnect, broker: Broker.Exness },
		});
		expect(fetchSpy).not.toHaveBeenCalled();
	});
});
