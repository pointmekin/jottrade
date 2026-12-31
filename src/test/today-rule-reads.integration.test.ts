import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { oneAccountScopeSchema } from "@/lib/analysis-scope";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { checkTarget } from "../../scripts/db/target";

// Runs in `npm run verify` on the seeded database, as user-isolation.integration.test.ts.
const verifyUrl = process.env.VERIFY_DATABASE_URL;

vi.mock("@/lib/auth", () => {
	throw new Error("A read in src/db must not use the session.");
});

const ALICE = "seed-alice";
const BOB = "seed-bob";
const ZONE = "UTC";
const NOT_FOUND = "Account not found.";

describe.skipIf(!verifyUrl)("today and rule reads that take a user", () => {
	let loadToday: typeof import("@/db/today").loadToday;
	let loadRuleInsights: typeof import("@/db/rule-insights").loadRuleInsights;
	let db: typeof import("@/db").db;
	let schema: typeof import("@/db/schema");
	let portfolioId = 0;
	let tradeId = 0;

	const scope = () =>
		oneAccountScopeSchema.parse({ portfolioId, timeZone: ZONE });

	beforeAll(async () => {
		const target = checkTarget({ ...process.env, DATABASE_URL: verifyUrl });
		if (!target.ok || !target.database.startsWith("jottrade_test_"))
			throw new Error("This test needs a disposable jottrade_test_* database.");
		if (process.env.DATABASE_URL !== verifyUrl)
			throw new Error("DATABASE_URL must equal VERIFY_DATABASE_URL.");
		({ db } = await import("@/db"));
		schema = await import("@/db/schema");
		({ loadToday } = await import("@/db/today"));
		({ loadRuleInsights } = await import("@/db/rule-insights"));
		const [account] = await db
			.insert(schema.portfolios)
			.values({ userId: ALICE, name: "Shared reads", currency: "USD" })
			.returning({ id: schema.portfolios.id });
		portfolioId = account.id;
		await db.insert(schema.riskRuleVersions).values({
			userId: ALICE,
			portfolioId,
			version: 1,
			rules: { v: 1, maxTradesPerDay: 5 },
			timezone: ZONE,
			effectiveFrom: new Date("2026-01-01T00:00:00Z"),
		});
		const [trade] = await db
			.insert(schema.trades)
			.values({
				userId: ALICE,
				portfolioId,
				symbol: "EURUSD",
				side: TradeSide.Long,
				status: TradeStatus.Open,
				quantity: "1",
				entryPrice: "1.1",
				entryDate: new Date(),
			})
			.returning({ id: schema.trades.id });
		tradeId = trade.id;
	});

	afterAll(async () => {
		if (portfolioId)
			await db
				.delete(schema.portfolios)
				.where(eq(schema.portfolios.id, portfolioId));
	});

	const answer = async () => {
		const [today, insights] = await Promise.all([
			loadToday(ALICE, portfolioId, ZONE),
			loadRuleInsights(ALICE, scope()),
		]);
		return {
			open: today.open.count,
			entered: today.rules?.trades?.entered,
			checked: insights?.tallies.reduce((sum, { pass }) => sum + pass, 0),
		};
	};

	it("gives the owner the day and the rule checks", async () => {
		expect(await answer()).toEqual({ open: 1, entered: 1, checked: 1 });
		expect(await loadRuleInsights(ALICE, scope())).toMatchObject({
			currentRules: { maxTradesPerDay: 5 },
			scopeIgnored: false,
		});
	});

	it("refuses the account of another user", async () => {
		await expect(loadToday(BOB, portfolioId, ZONE)).rejects.toThrow(NOT_FOUND);
		await expect(loadRuleInsights(BOB, scope())).rejects.toThrow(NOT_FOUND);
	});

	it("leaves a trade in the bin out", async () => {
		const setDeleted = (deletedAt: Date | null) =>
			db
				.update(schema.trades)
				.set({ deletedAt })
				.where(eq(schema.trades.id, tradeId));
		await setDeleted(new Date());
		try {
			expect(await answer()).toEqual({ open: 0, entered: 0, checked: 0 });
		} finally {
			await setDeleted(null);
		}
	});
});
