import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { type PlannedTrade, plannedTradeSchema } from "@/lib/planned-trade";
import { RiskRuleKind } from "@/lib/risk-rule-evaluation";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { checkTarget } from "../../scripts/db/target";

// Runs in `npm run verify` on the seeded database, as user-isolation.integration.test.ts.
const verifyUrl = process.env.VERIFY_DATABASE_URL;

vi.mock("@/lib/auth", () => {
	throw new Error("A read in src/db must not use the session.");
});

const ALICE = "seed-alice";
const BOB = "seed-bob";
const NOW = new Date("2026-10-09T14:00:00Z");
const SYNCED_AT = new Date("2026-10-09T13:50:00Z");
const EARLIER = new Date("2026-10-09T09:00:00Z");
const SYMBOL = "PLANTEST";

describe.skipIf(!verifyUrl)("check of a planned trade", () => {
	let checkPlannedTrade: typeof import("@/db/planned-trade").checkPlannedTrade;
	let db: typeof import("@/db").db;
	let schema: typeof import("@/db/schema");
	let portfolioId = 0;
	let bareId = 0;

	/** The saved contract is $50 for a move of 1.00, so one contract risks $50. */
	const plan = (patch: Partial<PlannedTrade> = {}) =>
		plannedTradeSchema.parse({
			symbol: SYMBOL,
			side: TradeSide.Long,
			entryPrice: "100",
			quantity: "2",
			initialStopPrice: "99",
			balanceAccount: "10000",
			...patch,
		});

	/** One row for each table, with a hash of all its content. */
	async function contentOfDatabase() {
		const { rows: tables } = await db.execute<{ name: string }>(
			sql`SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' ORDER BY 1`,
		);
		const content: Record<string, unknown> = {};
		for (const { name } of tables) {
			const { rows } = await db.execute(
				sql`SELECT count(*)::int AS count, md5(string_agg(t::text, ',' ORDER BY t::text)) AS hash FROM ${sql.identifier(name)} t`,
			);
			content[name] = rows[0];
		}
		return content;
	}

	beforeAll(async () => {
		const target = checkTarget({ ...process.env, DATABASE_URL: verifyUrl });
		if (!target.ok || !target.database.startsWith("jottrade_test_"))
			throw new Error("This test needs a disposable jottrade_test_* database.");
		if (process.env.DATABASE_URL !== verifyUrl)
			throw new Error("DATABASE_URL must equal VERIFY_DATABASE_URL.");
		({ db } = await import("@/db"));
		schema = await import("@/db/schema");
		({ checkPlannedTrade } = await import("@/db/planned-trade"));
		const [account, bare] = await db
			.insert(schema.portfolios)
			.values([
				{
					userId: ALICE,
					name: "Planned trades",
					currency: "USD",
					startingBalance: "10000",
					overallLossLimit: "350",
				},
				{ userId: ALICE, name: "No rules", currency: "USD" },
			])
			.returning({ id: schema.portfolios.id });
		portfolioId = account.id;
		bareId = bare.id;
		await db.insert(schema.riskRuleVersions).values({
			userId: ALICE,
			portfolioId,
			version: 1,
			rules: { v: 1, maxTradeRiskAmount: "250", maxTradesPerDay: 2 },
			timezone: "UTC",
			effectiveFrom: new Date("2026-01-01T00:00:00Z"),
		});
		await db.insert(schema.savedSymbols).values({
			userId: ALICE,
			symbol: SYMBOL,
			market: "FUTURE",
			sizeUnit: "CONTRACTS",
			pointValue: "50",
			quoteCurrency: "USD",
		});
		await db.insert(schema.brokerConnections).values({
			userId: ALICE,
			portfolioId,
			externalAccountId: "planned-trade-test",
			encryptedKey: "invented",
			keyHint: "test",
			lastSyncedAt: SYNCED_AT,
		});
		const { calculateInitialRisk } = await import("@/lib/trade-risk");
		const held = {
			symbol: SYMBOL,
			side: TradeSide.Long,
			entryPrice: "100",
			quantity: "4",
		};
		await db.insert(schema.trades).values({
			...held,
			...calculateInitialRisk({
				...held,
				entryDate: EARLIER.toISOString(),
				initialStopPrice: "99",
				pointValue: "50",
				confirmedUnitQuoteCurrency: "USD",
				accountCurrency: "USD",
			}),
			userId: ALICE,
			portfolioId,
			status: TradeStatus.Open,
			entryDate: EARLIER,
		});
	});

	afterAll(async () => {
		for (const id of [portfolioId, bareId])
			await db.delete(schema.portfolios).where(eq(schema.portfolios.id, id));
		await db
			.delete(schema.savedSymbols)
			.where(eq(schema.savedSymbols.symbol, SYMBOL));
	});

	it("joins the rules, the open trade, the contract, the size and the sync", async () => {
		const answer = await checkPlannedTrade(ALICE, portfolioId, plan(), NOW);
		expect(answer).toMatchObject({
			account: { id: portfolioId, name: "Planned trades" },
			checkedAt: NOW.toISOString(),
			sync: { lastSyncedAt: SYNCED_AT.toISOString() },
			plan: { risk: 100 },
			together: { trades: [{ symbol: SYMBOL, risk: 200 }], risk: 300 },
			// $250 less the $200 that is open is one contract.
			suggestedSize: { size: "1" },
		});
		const sentences = answer.rules?.flatMap(({ sentence }) => sentence ?? []);
		expect(sentences).toEqual([
			"Risk is $300.00 with your open trade, limit $250.00",
			"This is trade 2 today, limit 2",
		]);
	});

	it("reads the overall loss limit of a prop account", async () => {
		const setLimit = (overallLossLimit: string) =>
			db
				.update(schema.portfolios)
				.set({ overallLossLimit })
				.where(eq(schema.portfolios.id, portfolioId));
		await setLimit("250");
		try {
			// The overall limit breaks at $250, so there is no room for a contract.
			const answer = await checkPlannedTrade(ALICE, portfolioId, plan(), NOW);
			expect(answer.suggestedSize).toEqual({
				reason: "No size fits your loss limits.",
			});
		} finally {
			await setLimit("350");
		}
	});

	it("says that an account has no rules and no broker", async () => {
		const answer = await checkPlannedTrade(ALICE, bareId, plan(), NOW);
		expect(answer).toMatchObject({
			rules: null,
			noRules: "No rules for this account.",
			together: { trades: [], risk: 100 },
			sync: null,
		});
	});

	it("writes nothing", async () => {
		const before = await contentOfDatabase();
		await checkPlannedTrade(ALICE, portfolioId, plan(), NOW);
		await checkPlannedTrade(ALICE, portfolioId, plan({ quantity: "9" }));
		await expect(
			checkPlannedTrade(ALICE, portfolioId, plan({ initialStopPrice: "101" })),
		).rejects.toThrow("A long needs its stop below 100.");
		expect(await contentOfDatabase()).toEqual(before);
	});

	it("gives no data for the account of another user", async () => {
		await expect(
			checkPlannedTrade(BOB, portfolioId, plan(), NOW),
		).rejects.toThrow("Account not found.");
	});

	it("leaves a rule that is not set out of the sentences", async () => {
		const answer = await checkPlannedTrade(ALICE, portfolioId, plan(), NOW);
		const daily = answer.rules?.find(
			({ kind }) => kind === RiskRuleKind.DailyLoss,
		);
		expect(daily).toMatchObject({ status: "Not set", sentence: null });
	});
});
