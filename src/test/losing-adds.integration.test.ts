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
import { HabitGroup } from "@/lib/insights";
import { AddGap, AddOutcome } from "@/lib/losing-add";
import { ExecutionKind } from "@/lib/position";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { checkTarget } from "../../scripts/db/target";
import {
	FAKE_BINANCE_KEY,
	FAKE_BINANCE_SECRET,
	HOUR_MS,
	sampleBinance,
	startFakeBinance,
} from "../../scripts/verify/fake-binance";
import {
	FAKE_API_KEY,
	FAKE_PRIVATE_KEY,
	sampleAccount,
	startFakeExness,
} from "../../scripts/verify/fake-exness";

// Runs in `npm run verify` on the seeded database, as binance-sync.integration.test.ts.
const verifyUrl = process.env.VERIFY_DATABASE_URL;

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({ requireUserId: async () => session.userId }));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

const ago = (hours: number) => new Date(Date.now() - hours * HOUR_MS);

describe.skipIf(!verifyUrl)("Adds to a losing trade in saved trades", () => {
	let db: typeof import("@/db").db;
	let schema: typeof import("@/db/schema");
	let orm: typeof import("drizzle-orm");
	let adds: typeof import("@/db/losing-adds");
	let lists: typeof import("@/server/getTrades");
	let insights: typeof import("@/server/getInsights");
	let positions: typeof import("@/server/positionActions");
	let broker: typeof import("@/server/brokerActions");
	let portfolioId = 0;
	const users: string[] = [];
	const stops: (() => void)[] = [];

	beforeAll(async () => {
		const target = checkTarget({ ...process.env, DATABASE_URL: verifyUrl });
		if (!target.ok || !target.database.startsWith("jottrade_test_"))
			throw new Error("This test needs a disposable jottrade_test_* database.");
		if (process.env.DATABASE_URL !== verifyUrl)
			throw new Error("DATABASE_URL must equal VERIFY_DATABASE_URL.");
		({ db } = await import("@/db"));
		schema = await import("@/db/schema");
		orm = await import("drizzle-orm");
		adds = await import("@/db/losing-adds");
		lists = await import("@/server/getTrades");
		insights = await import("@/server/getInsights");
		positions = await import("@/server/positionActions");
		broker = await import("@/server/brokerActions");
	});
	beforeEach(async () => {
		session.userId = `losing-add-${randomUUID()}`;
		users.push(session.userId);
		await db.insert(schema.user).values({
			id: session.userId,
			name: "Losing add fixture",
			email: `${session.userId}@jottrade.test`,
			emailVerified: false,
		});
		portfolioId = await newAccount();
	});
	afterEach(() => {
		for (const stop of stops.splice(0)) stop();
		vi.unstubAllEnvs();
	});
	// The browser suite runs next on the same database.
	afterAll(async () => {
		if (users.length)
			await db.delete(schema.user).where(orm.inArray(schema.user.id, users));
	});

	async function newAccount() {
		const [account] = await db
			.insert(schema.portfolios)
			.values({ userId: session.userId, name: "Adds", currency: "USD" })
			.returning({ id: schema.portfolios.id });
		return account.id;
	}

	type NewTrade = Partial<typeof schema.trades.$inferInsert>;
	/** A closed long of 1 at 100, from `opened` to `closed` hours ago. */
	async function newTrade(opened: number, closed: number, values: NewTrade) {
		const [trade] = await db
			.insert(schema.trades)
			.values({
				userId: session.userId,
				portfolioId,
				symbol: "AAPL",
				side: TradeSide.Long,
				status: TradeStatus.Closed,
				entryDate: ago(opened),
				exitDate: ago(closed),
				entryPrice: "100",
				exitPrice: "100",
				quantity: "1",
				netPnl: "-5",
				...values,
			})
			.returning({ id: schema.trades.id });
		return trade.id;
	}
	const outcomesOf = async (account = portfolioId) =>
		Array.from(
			await adds.loadLosingAdds(session.userId, [account]),
			([, check]) => check.outcome,
		);
	const listed = async (account = portfolioId) => {
		const { trades } = await lists.getTrades({
			data: { portfolioId: account, habits: [HabitGroup.AddedToLosing] },
		});
		return trades.map(({ id }) => id).sort((a, b) => a - b);
	};
	const { Added, NotAdded, Unknown } = AddOutcome;

	it("shows the same trades on the trade page, in Habits and in the list", async () => {
		const first = await newTrade(10, 2, {});
		const add = await newTrade(8, 3, { entryPrice: "95", mistake: "FOMO" });
		await newTrade(7, 4, { entryPrice: "105" });
		const noPrice = await newTrade(6, 5, { entryPrice: null });
		const open = await newTrade(5, 5, {
			entryPrice: "90",
			status: TradeStatus.Open,
			exitDate: null,
			exitPrice: null,
			netPnl: null,
		});
		const before = await db
			.select()
			.from(schema.trades)
			.where(orm.eq(schema.trades.portfolioId, portfolioId));

		// The trade without a price was closed before the open one, so it changes nothing there.
		expect(await outcomesOf()).toEqual([
			NotAdded,
			Added,
			NotAdded,
			Unknown,
			Added,
		]);
		expect(await listed()).toEqual([add, open]);
		const habits = await insights.getHabitInsights({ data: { portfolioId } });
		expect(habits.losingAdds).toMatchObject({
			rows: [{ key: HabitGroup.AddedToLosing, count: 1, totalPnl: -5 }],
			notKnown: 1,
		});
		expect(habits.withMistake).toBe(1);
		const read = async (id: number) =>
			(await lists.getTradeById({ data: { portfolioId, id } }))?.losingAdd;
		expect(await read(add)).toMatchObject({
			outcome: Added,
			earlier: { tradeId: first, price: 100 },
			entry: { tradeId: add, price: 95 },
		});
		expect(await read(noPrice)).toEqual({
			outcome: Unknown,
			gap: AddGap.OwnPrice,
		});
		const [count] = await lists.getTradeCounts({
			data: {
				filters: [
					{ portfolioId, habits: [HabitGroup.AddedToLosing] },
					{ portfolioId },
				],
			},
		});
		expect(count).toBe(2);
		expect(
			await db
				.select()
				.from(schema.trades)
				.where(orm.eq(schema.trades.portfolioId, portfolioId)),
		).toEqual(before);
	});

	it("finds a second buy that the trader typed in the same minute, but not in the rows of a file", async () => {
		const entryDate = ago(5);
		const first = await newTrade(5, 2, { entryDate });
		const second = await newTrade(5, 2, { entryDate, entryPrice: "95" });
		expect(await outcomesOf()).toEqual([NotAdded, Added]);
		expect(await listed()).toEqual([second]);
		const read = await lists.getTradeById({
			data: { portfolioId, id: second },
		});
		expect(read?.losingAdd).toMatchObject({
			outcome: Added,
			earlier: { tradeId: first },
		});
		await db
			.update(schema.trades)
			.set({ brokerSource: "exness" })
			.where(orm.eq(schema.trades.portfolioId, portfolioId));
		expect(await outcomesOf()).toEqual([NotAdded, NotAdded]);
	});

	it("leaves out a trade in the bin, another account and another user", async () => {
		await newTrade(10, 2, { deletedAt: new Date() });
		await newTrade(10, 2, { portfolioId: await newAccount() });
		await newTrade(10, 2, { userId: "seed-bob" });
		await newTrade(8, 3, { entryPrice: "95" });
		expect(await outcomesOf()).toEqual([NotAdded]);
		expect(await listed()).toEqual([]);
	});

	it("reads the fills of one position, and only the part that is open", async () => {
		const id = await newTrade(10, 2, {
			status: TradeStatus.Open,
			exitDate: null,
			exitPrice: null,
			netPnl: null,
		});
		const { trade } = await (await import("@/db/positions")).loadPosition(
			session.userId,
			id,
		);
		let revision = trade.editRevision;
		const add = async (
			kind: ExecutionKind,
			hours: number,
			price: string,
			quantity: string,
		) => {
			await positions.addExecution({
				data: {
					tradeId: id,
					expectedRevision: revision++,
					kind,
					executedAt: ago(hours).toISOString(),
					price,
					quantity,
				},
			});
		};
		await add(ExecutionKind.Entry, 8, "110", "1");
		await add(ExecutionKind.Exit, 7, "112", "1");
		expect(await outcomesOf()).toEqual([NotAdded]);
		await add(ExecutionKind.Entry, 6, "104", "1");
		expect(await outcomesOf()).toEqual([Added]);
	});

	it("reads synced Exness rows, before and after they are grouped", async () => {
		const account = sampleAccount();
		const deal = {
			position: "9100",
			symbol: "XAUUSD",
			price: "2000",
			profit: "0",
		};
		account.deals = [
			{
				...deal,
				id: "1",
				time: ago(20),
				type: "open",
				direction: "buy",
				volume: "0.3",
			},
			{
				...deal,
				id: "2",
				time: ago(15),
				type: "close",
				direction: "sell",
				volume: "0.1",
			},
			{
				...deal,
				id: "3",
				time: ago(10),
				type: "close",
				direction: "sell",
				volume: "0.2",
			},
			{
				...deal,
				id: "4",
				position: "9101",
				price: "1990",
				time: ago(12),
				type: "open",
				direction: "buy",
				volume: "0.1",
			},
			{
				...deal,
				id: "5",
				position: "9101",
				time: ago(9),
				type: "close",
				direction: "sell",
				volume: "0.1",
			},
		];
		account.positions = [];
		account.balance = "0.00";
		const exness = await startFakeExness(account);
		stops.push(exness.stop);
		vi.stubEnv("EXNESS_API_URL", exness.url);
		const synced = await broker.connectBroker({
			data: {
				broker: Broker.Exness,
				apiKey: FAKE_API_KEY,
				privateKey: FAKE_PRIVATE_KEY,
				accountId: account.id,
				portfolioId: null,
			},
		});
		const rows = await db
			.select()
			.from(schema.trades)
			.where(orm.eq(schema.trades.portfolioId, synced.portfolioId));
		const legs = rows.filter((row) => row.brokerTicket === "9100");
		const add = rows.filter((row) => row.brokerTicket === "9101");
		expect([legs.length, add.length]).toEqual([2, 1]);
		expect(await listed(synced.portfolioId)).toEqual([add[0].id]);

		await positions.groupImportedTrades({
			data: {
				portfolioId: synced.portfolioId,
				tradeIds: legs.map(({ id }) => id),
			},
		});
		expect(await listed(synced.portfolioId)).toEqual([add[0].id]);
		expect((await outcomesOf(synced.portfolioId)).sort()).toEqual(
			[Added, NotAdded].sort(),
		);
	});

	it("reads the entries of a Binance position from the ledger", async () => {
		const account = sampleBinance();
		const sol = { symbol: "SOLUSDT", fee: 0.1 };
		account.trade({ ...sol, at: ago(40), quantity: -1, price: 150 });
		account.trade({ ...sol, at: ago(39), quantity: -1, price: 160 });
		account.trade({ ...sol, at: ago(38), quantity: 2, price: 140 });
		const binance = await startFakeBinance(account);
		stops.push(binance.stop);
		vi.stubEnv("BINANCE_API_URL", binance.url);
		const synced = await broker.connectBroker({
			data: {
				broker: Broker.Binance,
				accountId: "",
				apiKey: FAKE_BINANCE_KEY,
				privateKey: FAKE_BINANCE_SECRET,
				portfolioId: null,
			},
		});
		const read = () =>
			db
				.select()
				.from(schema.trades)
				.where(orm.eq(schema.trades.portfolioId, synced.portfolioId));
		const sold = (await read()).find(({ symbol }) => symbol === "SOLUSDT");
		if (!sold) throw new Error("No SOLUSDT trade.");
		// The long of BTCUSDT added at a better price.
		expect(await listed(synced.portfolioId)).toEqual([sold.id]);
		const readOne = async () =>
			(
				await lists.getTradeById({
					data: { portfolioId: synced.portfolioId, id: sold.id },
				})
			)?.losingAdd;
		expect(await readOne()).toMatchObject({
			outcome: Added,
			earlier: { price: 150 },
			entry: { price: 160 },
		});

		// Without the connection, the journal has only the average price.
		await broker.disconnectBroker({
			data: { connectionId: synced.connectionId },
		});
		expect(await readOne()).toEqual({
			outcome: Unknown,
			gap: AddGap.OwnEntries,
		});
		expect(await listed(synced.portfolioId)).toEqual([]);
	});
});
