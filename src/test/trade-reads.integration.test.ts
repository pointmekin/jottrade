import { and, eq, isNull } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { TradeStatus } from "@/lib/trade";
import { sortedTradeFilterSchema } from "@/lib/trade-sort";
import { checkTarget } from "../../scripts/db/target";

// Runs in `npm run verify` on the seeded database, as user-isolation.integration.test.ts.
const verifyUrl = process.env.VERIFY_DATABASE_URL;

vi.mock("@/lib/auth", () => {
	throw new Error("A read in src/db must not use the session.");
});

const ALICE = "seed-alice";
const BOB = "seed-bob";
const ACCOUNT = 1;
const ALICE_GROUP = { currency: "USD", ids: [1, 2] };
const MIXED_GROUP = { currency: "USD", ids: [1, 2, 4, 5] };

describe.skipIf(!verifyUrl)("trade reads that take a user", () => {
	let reads: typeof import("@/db/trades");
	let db: typeof import("@/db").db;
	let trades: typeof import("@/db/schema").trades;
	let tradeId = 0;

	const pageOf = (userId: string, portfolioId: unknown) =>
		reads.loadTrades(userId, {
			...sortedTradeFilterSchema.parse({ portfolioId }),
			page: 1,
		});
	const totalOf = async (userId: string, portfolioId: unknown) =>
		(await pageOf(userId, portfolioId)).total;

	beforeAll(async () => {
		const target = checkTarget({ ...process.env, DATABASE_URL: verifyUrl });
		if (!target.ok || !target.database.startsWith("jottrade_test_"))
			throw new Error("This test needs a disposable jottrade_test_* database.");
		if (process.env.DATABASE_URL !== verifyUrl)
			throw new Error("DATABASE_URL must equal VERIFY_DATABASE_URL.");
		({ db } = await import("@/db"));
		({ trades } = await import("@/db/schema"));
		reads = await import("@/db/trades");
		const [trade] = await db
			.select({ id: trades.id })
			.from(trades)
			.where(
				and(
					eq(trades.portfolioId, ACCOUNT),
					eq(trades.status, TradeStatus.Closed),
					isNull(trades.deletedAt),
					isNull(trades.groupedIntoId),
				),
			)
			.limit(1);
		tradeId = trade.id;
	});

	it("gives the owner the list, the trade and its fills", async () => {
		expect(await totalOf(ALICE, ACCOUNT)).toBeGreaterThan(0);
		for (const portfolioId of [ACCOUNT, ALICE_GROUP])
			expect(
				await reads.loadTrade(ALICE, { portfolioId, id: tradeId }),
			).toMatchObject({ id: tradeId, userId: ALICE });
		const { fills } = await reads.loadTradeFills(ALICE, tradeId);
		expect(fills).not.toHaveLength(0);
	});

	it("gives another user nothing", async () => {
		for (const portfolioId of [ACCOUNT, ALICE_GROUP])
			expect(await pageOf(BOB, portfolioId)).toMatchObject({
				trades: [],
				total: 0,
				closedSummary: { count: 0, netPnl: 0 },
				days: {},
			});
		const mixed = await pageOf(BOB, MIXED_GROUP);
		expect(mixed.total).toBeGreaterThan(0);
		expect(new Set(mixed.trades.map((trade) => trade.userId))).toEqual(
			new Set([BOB]),
		);
		for (const portfolioId of [ACCOUNT, MIXED_GROUP])
			expect(
				await reads.loadTrade(BOB, { portfolioId, id: tradeId }),
			).toBeNull();
		await expect(reads.loadTradeFills(BOB, tradeId)).rejects.toThrow(
			"Trade not found",
		);
	});

	it("leaves a trade in the bin out", async () => {
		const setDeleted = (deletedAt: Date | null) =>
			db.update(trades).set({ deletedAt }).where(eq(trades.id, tradeId));
		const one = await totalOf(ALICE, ACCOUNT);
		const all = await totalOf(ALICE, ALICE_GROUP);
		await setDeleted(new Date());
		try {
			expect(await totalOf(ALICE, ACCOUNT)).toBe(one - 1);
			expect(await totalOf(ALICE, ALICE_GROUP)).toBe(all - 1);
			expect(
				await reads.loadTrade(ALICE, { portfolioId: ACCOUNT, id: tradeId }),
			).toBeNull();
			await expect(reads.loadTradeFills(ALICE, tradeId)).rejects.toThrow(
				"Trade not found",
			);
		} finally {
			await setDeleted(null);
		}
	});
});
