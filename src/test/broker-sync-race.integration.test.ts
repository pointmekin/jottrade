// @vitest-environment node
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import {
	afterAll,
	afterEach,
	beforeAll,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import type { BrokerConnection } from "@/db/broker-connections";
import { Broker } from "@/lib/broker";
import { BROKER_RECORD_COLUMN } from "@/lib/broker-ledger";
import type { CsvRow } from "@/lib/import-values";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { checkTarget } from "../../scripts/db/target";

// Runs in `npm run verify` on the seeded database, as positions.integration.test.ts.
const verifyUrl = process.env.VERIFY_DATABASE_URL;

const OPENED = "2026-10-01T10:00:00.000Z";
const CLOSED = "2026-10-01T12:00:00.000Z";
const position = (ticket: string, recordId: string): CsvRow => ({
	ticket,
	symbol: "EURUSD",
	type: "buy",
	lots: "0.1",
	opening_time_utc: OPENED,
	opening_price: "1.1",
	closing_time_utc: "",
	closing_price: "",
	profit: "",
	commission: "0",
	swap: "0",
	close_reason: "",
	[BROKER_RECORD_COLUMN]: `1:${recordId}`,
});
const closed = (ticket: string, recordId: string): CsvRow => ({
	...position(ticket, recordId),
	closing_time_utc: CLOSED,
	closing_price: "1.105",
	profit: "50",
});
const deposit: CsvRow = {
	Type: "Deposit",
	"Adjustment date": OPENED,
	Adjustment: "1000",
	[BROKER_RECORD_COLUMN]: "1:deposit",
};

// The reads of one sync, by the table that the query selects from.
const Read = {
	Identities: 'from "import_identities"',
	Trades: 'from "trades"',
} as const;

describe.skipIf(!verifyUrl)("two commits of the same synced rows", () => {
	let db: typeof import("@/db").db;
	let schema: typeof import("@/db/schema");
	let orm: typeof import("drizzle-orm");
	let ledger: typeof import("@/broker/import-ledger");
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
		ledger = await import("@/broker/import-ledger");
	});
	afterEach(() => {
		vi.restoreAllMocks();
	});
	afterAll(async () => {
		if (users.length)
			await db.delete(schema.user).where(orm.inArray(schema.user.id, users));
	});

	async function newConnection(): Promise<BrokerConnection> {
		const userId = `race-${randomUUID()}`;
		await db.insert(schema.user).values({
			id: userId,
			name: "Race Fixture",
			email: `${userId}@jottrade.test`,
			emailVerified: false,
		});
		users.push(userId);
		const [{ id: portfolioId }] = await db
			.insert(schema.portfolios)
			.values({ userId, name: "Race", currency: "USD" })
			.returning();
		const [connection] = await db
			.insert(schema.brokerConnections)
			.values({
				userId,
				portfolioId,
				broker: Broker.Exness,
				externalAccountId: "1",
				encryptedKey: "unused",
				keyHint: "unused",
			})
			.returning();
		return connection;
	}
	const run = (
		connection: BrokerConnection,
		trades: CsvRow[],
		adjustments: CsvRow[] = [],
	) =>
		ledger.importLedger(connection, "USD", { trades, adjustments, deals: [] });

	/** Runs `commit` one time, directly after the given read of the next sync. */
	function afterRead(
		read: string,
		nth: number,
		commit: () => Promise<unknown>,
	) {
		const query = Pool.prototype.query;
		let seen = 0;
		const state = { hasCommitted: false };
		vi.spyOn(Pool.prototype, "query").mockImplementation(async function (
			this: Pool,
			...args: unknown[]
		) {
			const result = await Reflect.apply(query, this, args);
			const { text } = args[0] as { text: string };
			if (state.hasCommitted || !text.includes(read)) return result;
			seen++;
			if (seen === nth) {
				state.hasCommitted = true;
				await commit();
			}
			return result;
		} as typeof query);
		return state;
	}

	async function journal({ portfolioId }: BrokerConnection) {
		const { cashFlows, trades } = schema;
		const storedTrades = await db
			.select({
				status: trades.status,
				ticket: trades.brokerTicket,
				source: trades.brokerSource,
				netPnl: trades.netPnl,
			})
			.from(trades)
			.where(orm.eq(trades.portfolioId, portfolioId))
			.orderBy(trades.id);
		const storedFlows = await db
			.select({ amount: cashFlows.amount })
			.from(cashFlows)
			.where(orm.eq(cashFlows.portfolioId, portfolioId));
		return { storedTrades, storedFlows };
	}

	async function saveCsvTrade({ userId, portfolioId }: BrokerConnection) {
		await db.insert(schema.trades).values({
			userId,
			portfolioId,
			symbol: "EURUSD",
			side: TradeSide.Long,
			status: TradeStatus.Closed,
			entryDate: new Date(OPENED),
			entryPrice: "1.1",
			quantity: "0.1",
			exitDate: new Date(CLOSED),
			exitPrice: "1.105",
			netPnl: "50",
			brokerSource: "exness",
			brokerTicket: "1",
		});
	}
	const savePosition = (connection: BrokerConnection) =>
		run(connection, [position("1", "open")]);
	const nothing = async () => {};
	const scenarios = [
		{ name: "a new trade", before: nothing, rows: [closed("1", "a")] },
		{ name: "a new position", before: nothing, rows: [position("1", "open")] },
		{
			name: "the close of a position",
			before: savePosition,
			rows: [closed("1", "a")],
		},
		{
			name: "a partial close",
			before: savePosition,
			rows: [closed("1", "part"), position("1", "rest")],
		},
		{
			name: "a trade from a CSV file",
			before: saveCsvTrade,
			rows: [closed("1", "a")],
		},
	];
	const moments = [
		{ moment: "the first identity read", read: Read.Identities, nth: 1 },
		{ moment: "the trade read", read: Read.Trades, nth: 1 },
		{ moment: "the last identity read", read: Read.Identities, nth: 2 },
	];
	const cases = scenarios.flatMap((scenario) =>
		moments.map((moment) => ({ ...scenario, ...moment })),
	);

	it.each(cases)(
		"counts $name once when another commit lands after $moment",
		async ({ before, rows, read, nth }) => {
			const [single, raced] = [await newConnection(), await newConnection()];
			await before(single);
			await before(raced);
			await run(single, rows);
			const expected = await journal(single);

			const state = afterRead(read, nth, () => run(raced, rows));
			const [outcome] = await Promise.allSettled([run(raced, rows)]);
			vi.restoreAllMocks();

			expect(state.hasCommitted).toBe(true);
			expect(await journal(raced)).toEqual(expected);
			if (outcome.status === "rejected")
				expect(outcome.reason.message).toContain("import preview changed");
			// The commit can be too late for the reads. Then the plan is refused.
			const isAfterReads = nth === 2;
			expect(outcome.status).toBe(isAfterReads ? "rejected" : "fulfilled");

			expect(await run(raced, rows)).toEqual({
				trades: 0,
				accountEntries: 0,
				needsReview: 0,
			});
			expect(await journal(raced)).toEqual(expected);
		},
		20_000,
	);

	it.each([1, 2])(
		"counts a deposit once when another commit lands after identity read %i",
		async (nth) => {
			const connection = await newConnection();
			const state = afterRead(Read.Identities, nth, () =>
				run(connection, [], [deposit]),
			);
			await Promise.allSettled([run(connection, [], [deposit])]);
			vi.restoreAllMocks();

			expect(state.hasCommitted).toBe(true);
			expect((await journal(connection)).storedFlows).toHaveLength(1);
		},
		20_000,
	);
});
