import { and, eq, isNull } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { analysisScopeSchema } from "@/lib/analysis-scope";
import { TradeStatus } from "@/lib/trade";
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
const BOB_GROUP = { currency: "USD", ids: [4, 5] };
const MIXED_GROUP = { currency: "USD", ids: [1, 2, 4, 5] };

describe.skipIf(!verifyUrl)("habit reads that take a user", () => {
	let loadHabitInsights: typeof import("@/db/habit-insights").loadHabitInsights;
	let db: typeof import("@/db").db;
	let trades: typeof import("@/db/schema").trades;

	const read = (userId: string, portfolioId: unknown) =>
		loadHabitInsights(
			userId,
			analysisScopeSchema.parse({ portfolioId, timeZone: "UTC" }),
		);
	const countOf = async (userId: string, portfolioId: unknown) =>
		(await read(userId, portfolioId)).closedTrades;

	beforeAll(async () => {
		const target = checkTarget({ ...process.env, DATABASE_URL: verifyUrl });
		if (!target.ok || !target.database.startsWith("jottrade_test_"))
			throw new Error("This test needs a disposable jottrade_test_* database.");
		if (process.env.DATABASE_URL !== verifyUrl)
			throw new Error("DATABASE_URL must equal VERIFY_DATABASE_URL.");
		({ db } = await import("@/db"));
		({ trades } = await import("@/db/schema"));
		({ loadHabitInsights } = await import("@/db/habit-insights"));
	});

	it("gives another user nothing", async () => {
		expect(await countOf(ALICE, ACCOUNT)).toBeGreaterThan(0);
		for (const portfolioId of [ACCOUNT, ALICE_GROUP])
			expect(await read(BOB, portfolioId)).toMatchObject({
				closedTrades: 0,
				withMistake: 0,
				trades: [],
			});
		expect(await read(BOB, MIXED_GROUP)).toEqual(await read(BOB, BOB_GROUP));
	});

	it("leaves a trade in the bin out", async () => {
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
		const setDeleted = (deletedAt: Date | null) =>
			db.update(trades).set({ deletedAt }).where(eq(trades.id, trade.id));
		const one = await countOf(ALICE, ACCOUNT);
		const all = await countOf(ALICE, ALICE_GROUP);
		await setDeleted(new Date());
		try {
			const { closedTrades, trades: listed } = await read(ALICE, ACCOUNT);
			expect(closedTrades).toBe(one - 1);
			expect(listed).toHaveLength(one - 1);
			expect(await countOf(ALICE, ALICE_GROUP)).toBe(all - 1);
		} finally {
			await setDeleted(null);
		}
	});
});
