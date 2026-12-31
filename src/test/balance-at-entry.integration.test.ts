import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AccountEntryKind } from "@/lib/account-entry";
import { summarizeTrades } from "@/lib/analytics";
import { ExecutionKind } from "@/lib/position";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { checkTarget } from "../../scripts/db/target";

// Runs in `npm run verify` on the seeded database, as user-isolation.integration.test.ts.
const verifyUrl = process.env.VERIFY_DATABASE_URL;

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({ requireUserId: async () => session.userId }));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

const ALICE = "seed-alice";
const BOB = "seed-bob";
const START = Date.parse("2026-03-02T00:00:00Z");
/** Few moments for many trades, so entries and exits often have the same time. */
const MOMENTS = 40;
const RANDOM_TRADES = 200;

/** A fixed sequence, so a failure repeats. */
function randomSource(seed: number) {
	let state = seed;
	return (limit: number) => {
		state = (state * 48271) % 2147483647;
		return state % limit;
	};
}

const at = (moment: number) => new Date(START + moment * 60_000);

describe.skipIf(!verifyUrl)("the balance at the entry of a trade", () => {
	let db: typeof import("@/db").db;
	let schema: typeof import("@/db/schema");
	let orm: typeof import("drizzle-orm");
	let reads: typeof import("@/server/getTrades");
	let loadAccountHistory: typeof import("@/db/account-history").loadAccountHistory;
	const accounts: number[] = [];

	beforeAll(async () => {
		const target = checkTarget({ ...process.env, DATABASE_URL: verifyUrl });
		if (!target.ok || !target.database.startsWith("jottrade_test_"))
			throw new Error("This test needs a disposable jottrade_test_* database.");
		if (process.env.DATABASE_URL !== verifyUrl)
			throw new Error("DATABASE_URL must equal VERIFY_DATABASE_URL.");
		({ db } = await import("@/db"));
		schema = await import("@/db/schema");
		orm = await import("drizzle-orm");
		reads = await import("@/server/getTrades");
		({ loadAccountHistory } = await import("@/db/account-history"));
		session.userId = ALICE;
	});

	afterAll(async () => {
		if (accounts.length)
			await db
				.delete(schema.portfolios)
				.where(orm.inArray(schema.portfolios.id, accounts));
	});

	async function addAccount(userId = ALICE) {
		const [{ id }] = await db
			.insert(schema.portfolios)
			.values({ userId, name: "Balance fixture" })
			.returning({ id: schema.portfolios.id });
		accounts.push(id);
		return id;
	}

	type Fill = { moment: number; pnl: string | null };
	type Row = {
		userId?: string;
		entry: number;
		exit?: number | null;
		status?: TradeStatus;
		netPnl?: string | null;
		exits?: Fill[];
		/** A position with fills that has no exit. */
		isFilled?: boolean;
		groupedIntoId?: number;
	};

	async function addTrades(portfolioId: number, rows: Row[]) {
		const added = await db
			.insert(schema.trades)
			.values(
				rows.map(({ exits = [], ...row }) => ({
					userId: row.userId ?? ALICE,
					portfolioId,
					symbol: "EURUSD",
					side: TradeSide.Long,
					status: row.status ?? TradeStatus.Closed,
					entryDate: at(row.entry),
					exitDate: row.exit == null ? null : at(row.exit),
					netPnl: row.netPnl,
					executionCount: exits.length || row.isFilled ? exits.length + 1 : 0,
					groupedIntoId: row.groupedIntoId,
				})),
			)
			.returning({ id: schema.trades.id });
		const fills = rows.flatMap(({ userId = ALICE, exits = [] }, index) =>
			exits.map((fill, order) => ({
				userId,
				portfolioId,
				tradeId: added[index].id,
				kind: ExecutionKind.Exit,
				executedAt: at(fill.moment),
				price: "1",
				quantity: "1",
				realizedPnl: fill.pnl,
				sequence: order + 2,
			})),
		);
		if (fills.length) await db.insert(schema.tradeExecutions).values(fills);
		return added.map(({ id }) => id);
	}

	const addTrade = async (portfolioId: number, row: Row) =>
		(await addTrades(portfolioId, [row]))[0];

	const addFlow = (
		portfolioId: number,
		moment: number,
		amount: string,
		kind: AccountEntryKind = AccountEntryKind.Deposit,
	) =>
		db.insert(schema.cashFlows).values({
			userId: ALICE,
			portfolioId,
			amount,
			kind,
			occurredAt: at(moment),
		});

	async function balanceAtEntry(portfolioId: number, id: number) {
		const trade = await reads.getTradeById({ data: { portfolioId, id } });
		return trade?.accountReturn.balanceAtEntry;
	}

	/** The rule of Home and Insights over the whole history: the reference. */
	async function expectSameAsHistory(portfolioId: number) {
		const history = await loadAccountHistory(ALICE, portfolioId);
		expect(history.trades.length).toBeGreaterThan(0);
		const expected = history.trades.map(({ id, entryDate }) => {
			const beforeEntry = {
				from: null,
				to: new Date(entryDate.getTime() - 1),
			};
			const { stats } = summarizeTrades(
				history.trades,
				history.cashFlows,
				beforeEntry,
			);
			return [id, stats.totalBalance];
		});
		const actual = await Promise.all(
			history.trades.map(async ({ id }) => [
				id,
				await balanceAtEntry(portfolioId, id),
			]),
		);
		expect(actual).toEqual(expected);
	}

	it("counts each result, exit and cash flow before the entry, and nothing else", async () => {
		const account = await addAccount();
		const other = await addAccount();
		const id = await addTrade(account, { entry: 20, exit: 30, netPnl: "10" });
		await expect(balanceAtEntry(account, id)).resolves.toBe(0);

		await addFlow(account, 1, "1000");
		await addFlow(account, 2, "-100", AccountEntryKind.Withdrawal);
		await addFlow(account, 3, "-0.75", AccountEntryKind.Adjustment);
		await addTrade(account, { entry: 1, exit: 19, netPnl: "50.5" });
		// Closed without an exit time: realized at its entry.
		await addTrade(account, { entry: 5, exit: null, netPnl: "7" });
		// The last exit takes the rounding rest: 20.01, not 20.
		await addTrade(account, {
			entry: 1,
			exit: 8,
			netPnl: "20.01",
			exits: [
				{ moment: 6, pnl: "10" },
				{ moment: 8, pnl: "10" },
			],
		});
		// Only the exit before the entry counts, for a position that closed later and for one that is open.
		await addTrade(account, {
			entry: 1,
			exit: 25,
			netPnl: "300",
			exits: [
				{ moment: 10, pnl: "3" },
				{ moment: 25, pnl: "297" },
			],
		});
		await addTrade(account, {
			entry: 1,
			status: TradeStatus.Open,
			exits: [{ moment: 10, pnl: "4" }],
		});
		const balance = 1000 - 100 - 0.75 + 50.5 + 7 + 20.01 + 3 + 4;
		await expect(balanceAtEntry(account, id)).resolves.toBe(balance);

		// None of these is money of this account before the entry.
		await addFlow(account, 20, "5000");
		await addFlow(other, 1, "5000");
		await addTrade(other, { entry: 1, exit: 2, netPnl: "5000" });
		await addTrade(account, { entry: 1, exit: 20, netPnl: "5000" });
		await addTrade(account, { entry: 1, exit: 2, netPnl: null });
		for (const status of [TradeStatus.Open, TradeStatus.Pending])
			await addTrade(account, { entry: 1, status, netPnl: "5000" });
		await addTrade(account, {
			entry: 1,
			exit: 2,
			netPnl: "5000",
			groupedIntoId: id,
		});
		await addTrade(account, {
			userId: BOB,
			entry: 1,
			exit: 2,
			netPnl: "5000",
		});
		await expect(balanceAtEntry(account, id)).resolves.toBe(balance);
		await expectSameAsHistory(account);
	});

	it("rounds half a cent up for imported results with three decimals", async () => {
		const account = await addAccount();
		const id = await addTrade(account, { entry: 20, exit: 30, netPnl: "10" });
		for (const netPnl of ["0.10", "0.10", "0.085"])
			await addTrade(account, { entry: 1, exit: 2, netPnl });
		await expect(balanceAtEntry(account, id)).resolves.toBe(0.29);
		await expectSameAsHistory(account);
	});

	it("gives the same balance as the whole history for random accounts", async () => {
		const random = randomSource(20261225);
		const money = () => ((random(200_000) - 100_000) / 100).toFixed(2);
		const account = await addAccount();
		const anyStatus = [
			TradeStatus.Closed,
			TradeStatus.Closed,
			TradeStatus.Open,
			TradeStatus.Pending,
		];
		for (let index = 0; index < 20; index++)
			await addFlow(
				account,
				random(MOMENTS),
				money(),
				Object.values(AccountEntryKind)[index % 3],
			);
		const rows = Array.from({ length: RANDOM_TRADES }, () => {
			const entry = random(MOMENTS);
			const status = anyStatus[random(anyStatus.length)];
			const isClosed = status === TradeStatus.Closed;
			const exits = Array.from({ length: random(4) }, () => ({
				moment: entry + random(MOMENTS / 2),
				pnl: random(8) ? money() : null,
			}));
			return {
				entry,
				status,
				exit: isClosed && random(5) ? entry + random(MOMENTS / 2) : null,
				netPnl: isClosed && random(8) ? money() : null,
				exits,
				isFilled: random(6) === 0,
			};
		});
		await addTrades(account, rows);
		// PostgreSQL keeps microseconds, and the page reads milliseconds.
		await db.execute(orm.sql`
			UPDATE trades SET entry_date = entry_date + (id % 3) * interval '400 microseconds',
				exit_date = exit_date + (id % 2) * interval '700 microseconds'
			WHERE portfolio_id = ${account}`);
		await db.execute(orm.sql`
			UPDATE trade_executions SET executed_at = executed_at + (id % 3) * interval '300 microseconds'
			WHERE portfolio_id = ${account}`);
		await expectSameAsHistory(account);
	}, 30_000);

	it("reads a few rows, however many trades the account has", async () => {
		const account = await addAccount();
		const id = await addTrade(account, { entry: 20, exit: 30, netPnl: "10" });
		await addTrades(
			account,
			Array.from({ length: 30 }, () => ({ entry: 1, exit: 2, netPnl: "1" })),
		);
		const query = vi.spyOn(Pool.prototype, "query");
		try {
			await expect(balanceAtEntry(account, id)).resolves.toBe(30);
			const results = await Promise.all(
				query.mock.results.map(
					({ value }) => value as Promise<{ rows: unknown[] }>,
				),
			);
			expect(results.length).toBeGreaterThan(0);
			// The trade, the balance, and the trades open during this one: only itself. It has no tags.
			expect(results.flatMap(({ rows }) => rows)).toHaveLength(3);
		} finally {
			query.mockRestore();
		}
	});
});
