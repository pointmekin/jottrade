import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { SortDirection, TradeSortField } from "@/lib/trade-sort";
import { checkTarget } from "../../scripts/db/target";

// Needs the disposable, seeded database of `npm run verify`. See user-isolation.integration.test.ts.
const verifyUrl = process.env.VERIFY_DATABASE_URL;

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({
	requireUserId: async () => {
		if (!session.userId) throw new Error("Unauthorized");
		return session.userId;
	},
}));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

// Seed facts from scripts/db/seed-accounts.ts.
const ALICE = "seed-alice";
const BOB = "seed-bob";
const ALICE_ACCOUNT = 1;
const BOB_ACCOUNT = 4;

describe.skipIf(!verifyUrl)("the trades around a trade", () => {
	let reads: typeof import("@/server/getTrades");
	let aliceTradeId: number;

	beforeAll(async () => {
		const target = checkTarget({ ...process.env, DATABASE_URL: verifyUrl });
		if (!target.ok || !target.database.startsWith("jottrade_test_"))
			throw new Error("Needs a disposable jottrade_test_* database.");
		if (process.env.DATABASE_URL !== verifyUrl)
			throw new Error("DATABASE_URL must equal VERIFY_DATABASE_URL.");
		reads = await import("@/server/getTrades");
		session.userId = ALICE;
		[aliceTradeId] = await reads.getTradeIds({
			data: { portfolioId: ALICE_ACCOUNT },
		});
	});

	afterAll(() => {
		session.userId = "";
	});

	it("walks the trades around a trade in the order and the filter of the list", async () => {
		session.userId = ALICE;
		const filters = [
			{},
			{ sort: TradeSortField.Symbol, dir: SortDirection.Asc },
			{ sort: TradeSortField.NetPnl, dir: SortDirection.Desc },
			{ side: TradeSide.Short, sort: TradeSortField.ReturnPercent },
			{ status: TradeStatus.Closed, symbol: "SPY" },
		];
		for (const filter of filters) {
			const data = { ...filter, portfolioId: ALICE_ACCOUNT };
			const ids = await reads.getTradeIds({ data });
			expect(ids.length).toBeGreaterThan(1);
			const walked = await Promise.all(
				ids.map((id) => reads.getTradeNeighbours({ data: { ...data, id } })),
			);
			expect(walked).toEqual(
				ids.map((_, index) => ({
					previousId: ids[index - 1] ?? null,
					nextId: ids[index + 1] ?? null,
					position: index + 1,
					total: ids.length,
					page: 1,
				})),
			);
		}
	});

	it("gives no neighbours outside the user's own list", async () => {
		const read = (portfolioId: number, id: number, symbol?: string) =>
			reads.getTradeNeighbours({ data: { portfolioId, id, symbol } });
		session.userId = ALICE;
		await expect(read(ALICE_ACCOUNT, aliceTradeId)).resolves.not.toBeNull();
		await expect(read(ALICE_ACCOUNT, aliceTradeId, "NONE")).resolves.toBeNull();
		await expect(read(BOB_ACCOUNT, aliceTradeId)).resolves.toBeNull();

		session.userId = BOB;
		await expect(read(ALICE_ACCOUNT, aliceTradeId)).resolves.toBeNull();
		await expect(read(BOB_ACCOUNT, aliceTradeId)).resolves.toBeNull();
		const own = await reads.getTradeIds({
			data: { portfolioId: BOB_ACCOUNT },
		});
		for (const id of own) {
			const around = await read(BOB_ACCOUNT, id);
			expect(around?.total).toBe(own.length);
			for (const neighbour of [around?.previousId, around?.nextId])
				if (neighbour) expect(own).toContain(neighbour);
		}
	});
});
