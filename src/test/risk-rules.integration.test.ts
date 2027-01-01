import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { RiskRuleKind, RuleOutcome } from "@/lib/risk-rule-evaluation";
import { DailyLossUnit } from "@/lib/risk-rules";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { calculateInitialRisk } from "@/lib/trade-risk";
import { RiskCaptureSource } from "@/lib/trade-risk-schema";
import { checkTarget } from "../../scripts/db/target";

// Runs in `npm run verify` on the seeded database, as user-isolation.integration.test.ts.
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
const ALICE_MAIN = 1;
const ALICE_PROP = 2;
const ALICE_EUR = 3;
const BOB_ACCOUNT = 4;
const BOB_NO_TIMEZONE = 5;
const RULES = { maxTradesPerDay: 3 };
const SYMBOL = "RULECHECK";
const DRAFT_ID = "0b7e3f52-4c1d-4e8a-9f3b-6a2d1c5e7f90";

describe.skipIf(!verifyUrl)("risk rules on the seeded database", () => {
	let server: typeof import("@/server/riskRuleActions");
	let accounts: typeof import("@/server/portfolioActions");
	let tradeActions: typeof import("@/server/tradeActions");
	let db: typeof import("@/db").db;
	let schema: typeof import("@/db/schema");
	let orm: typeof import("drizzle-orm");

	const versionsOf = (portfolioId: number) =>
		db
			.select()
			.from(schema.riskRuleVersions)
			.where(orm.eq(schema.riskRuleVersions.portfolioId, portfolioId))
			.orderBy(schema.riskRuleVersions.version);

	beforeAll(async () => {
		const target = checkTarget({ ...process.env, DATABASE_URL: verifyUrl });
		if (!target.ok || !target.database.startsWith("jottrade_test_")) {
			throw new Error(
				"Isolation tests need a disposable jottrade_test_* database.",
			);
		}
		if (process.env.DATABASE_URL !== verifyUrl) {
			throw new Error("DATABASE_URL must equal VERIFY_DATABASE_URL.");
		}
		({ db } = await import("@/db"));
		schema = await import("@/db/schema");
		orm = await import("drizzle-orm");
		server = await import("@/server/riskRuleActions");
		accounts = await import("@/server/portfolioActions");
		tradeActions = await import("@/server/tradeActions");
	});

	afterAll(async () => {
		if (!db) return;
		await db.delete(schema.trades).where(orm.eq(schema.trades.symbol, SYMBOL));
		await db
			.delete(schema.riskRuleVersions)
			.where(orm.eq(schema.riskRuleVersions.userId, ALICE));
	});

	it("keeps each version and writes nothing for a save with no change", async () => {
		session.userId = ALICE;
		const first = { portfolioId: ALICE_PROP, rules: RULES };

		expect(await server.saveRiskRules({ data: first })).toEqual({
			saved: true,
		});
		const [v1] = await versionsOf(ALICE_PROP);
		expect(await server.saveRiskRules({ data: first })).toEqual({
			saved: false,
		});
		await server.saveRiskRules({
			data: {
				portfolioId: ALICE_PROP,
				rules: {
					dailyLoss: { unit: DailyLossUnit.BalancePercent, value: "2" },
				},
			},
		});
		await server.clearRiskRules({ data: { portfolioId: ALICE_PROP } });

		const rows = await versionsOf(ALICE_PROP);
		expect(rows.map((row) => row.version)).toEqual([1, 2, 3]);
		expect(rows[0]).toEqual(v1);
		expect(v1).toMatchObject({
			userId: ALICE,
			rules: { v: 1, ...RULES },
			timezone: "UTC",
		});
		expect(rows[2].rules).toEqual({ v: 1 });
		const { current } = await server.getRiskRules({
			data: { portfolioId: ALICE_PROP },
		});
		expect(current).toMatchObject({ version: 3, rules: { v: 1 } });
	});

	it("treats an equal decimal in another form as no change", async () => {
		session.userId = ALICE;
		const save = (value: string) =>
			server.saveRiskRules({
				data: { portfolioId: ALICE_EUR, rules: { maxTradeRiskAmount: value } },
			});

		expect(await save("500")).toEqual({ saved: true });
		expect(await save("500.00")).toEqual({ saved: false });
		expect(await save("0500.0")).toEqual({ saved: false });
		expect(await versionsOf(ALICE_EUR)).toHaveLength(1);
	});

	it("does not write a clear when the account has no rules", async () => {
		session.userId = ALICE;

		expect(
			await server.clearRiskRules({ data: { portfolioId: ALICE_MAIN } }),
		).toEqual({ saved: false });
		expect(await versionsOf(ALICE_MAIN)).toEqual([]);
	});

	it("rejects a save when the account has no review timezone", async () => {
		session.userId = BOB;

		await expect(
			server.saveRiskRules({
				data: { portfolioId: BOB_NO_TIMEZONE, rules: RULES },
			}),
		).rejects.toThrow("Choose your review timezone first.");
		expect(await versionsOf(BOB_NO_TIMEZONE)).toEqual([]);
	});

	it("does not let another user read, save or clear rules", async () => {
		session.userId = BOB;
		const before = await versionsOf(ALICE_PROP);
		const data = { portfolioId: ALICE_PROP };

		for (const call of [
			() => server.getRiskRules({ data }),
			() =>
				server.saveRiskRules({
					data: { ...data, rules: { maxTradesPerDay: 1 } },
				}),
			() => server.clearRiskRules({ data }),
		])
			await expect(call()).rejects.toThrow("Account not found.");
		expect(await versionsOf(ALICE_PROP)).toEqual(before);
	});

	it("returns the version in effect and the day of the entry, only to the owner", async () => {
		session.userId = ALICE;
		await server.saveRiskRules({
			data: { portfolioId: ALICE_PROP, rules: RULES },
		});
		const entryDate = new Date(Date.now() + 60_000).toISOString();
		const data = { portfolioId: ALICE_PROP, entryDate };

		const context = await server.getRuleContext({ data });
		const before = await server.getRuleContext({
			data: { ...data, entryDate: "2020-01-01T00:00:00.000Z" },
		});

		expect(context).toMatchObject({
			version: { rules: { v: 1, ...RULES }, timezone: "UTC" },
			dayKey: entryDate.slice(0, 10),
		});
		expect(before.version).toBeNull();
		session.userId = BOB;
		await expect(server.getRuleContext({ data })).rejects.toThrow(
			"Account not found.",
		);
	});

	it("deletes the versions with the account", async () => {
		session.userId = ALICE;
		const [account] = await db
			.insert(schema.portfolios)
			.values({ userId: ALICE, name: "Rules fixture", reviewTimezone: "UTC" })
			.returning({ id: schema.portfolios.id });
		await server.saveRiskRules({
			data: { portfolioId: account.id, rules: RULES },
		});
		expect(await versionsOf(account.id)).toHaveLength(1);

		await accounts.deleteAccount({
			data: { id: account.id, confirmName: "Rules fixture" },
		});

		expect(await versionsOf(account.id)).toEqual([]);
	});

	const logTrade = (
		portfolioId: number,
		entryDate: string,
		entryPrice = "100",
	) =>
		tradeActions.createTrade({
			data: {
				portfolioId,
				entryDate,
				symbol: SYMBOL,
				side: TradeSide.Long,
				entryPrice,
				quantity: "1",
			},
		});
	const storedCheck = async (id: number) => {
		const [row] = await db
			.select({ ruleCheck: schema.trades.ruleCheck })
			.from(schema.trades)
			.where(orm.eq(schema.trades.id, id));
		return row.ruleCheck;
	};
	const countOf = (check: Awaited<ReturnType<typeof storedCheck>>) =>
		check?.outcomes.find((item) => item.kind === RiskRuleKind.DailyTradeCount);

	it("checks a trade only with the rules and day facts of its own account", async () => {
		session.userId = ALICE;
		await server.saveRiskRules({
			data: { portfolioId: ALICE_PROP, rules: RULES },
		});
		const entryDate = new Date(Date.now() + 60_000).toISOString();
		session.userId = BOB;
		const bob = await logTrade(BOB_ACCOUNT, entryDate);
		await expect(logTrade(ALICE_PROP, entryDate)).rejects.toThrow(
			"Account not found.",
		);
		session.userId = ALICE;
		const { enteredCount } = await server.getRuleContext({
			data: { portfolioId: ALICE_PROP, entryDate },
		});
		const main = await logTrade(ALICE_MAIN, entryDate);
		const prop = await logTrade(ALICE_PROP, entryDate);

		expect(bob.ruleCheck).toBeNull();
		expect(await storedCheck(bob.id)).toBeNull();
		expect(await storedCheck(main.id)).toBeNull();
		const stored = await storedCheck(prop.id);
		expect(stored).toEqual(prop.ruleCheck);
		expect(stored).toMatchObject({ v: 1, timezone: "UTC" });
		expect(countOf(stored)).toMatchObject({
			limit: 3,
			actual: enteredCount + 1,
		});
	});

	it("checks a trade logged in the same minute as the save with that version, and not with a later save in that minute", async () => {
		session.userId = ALICE;
		const [account] = await db
			.insert(schema.portfolios)
			.values({ userId: ALICE, name: "Same minute", reviewTimezone: "UTC" })
			.returning({ id: schema.portfolios.id });
		await server.saveRiskRules({
			data: { portfolioId: account.id, rules: RULES },
		});
		// The entry input has minute precision.
		const minute = new Date();
		minute.setUTCSeconds(0, 0);

		const logged = await logTrade(account.id, minute.toISOString());
		const now = await server.getTradeRuleCheckNow({
			data: { portfolioId: account.id, tradeId: logged.id },
		});

		expect(logged.ruleCheck).toMatchObject({ version: 1 });
		expect(now).toMatchObject({
			version: 1,
			outcomes: logged.ruleCheck?.outcomes,
		});
		session.userId = BOB;
		await expect(
			server.getTradeRuleCheckNow({
				data: { portfolioId: account.id, tradeId: logged.id },
			}),
		).rejects.toThrow("Account not found.");
		session.userId = ALICE;
		await server.saveRiskRules({
			data: { portfolioId: account.id, rules: { maxTradesPerDay: 1 } },
		});
		const later = await server.getTradeRuleCheckNow({
			data: { portfolioId: account.id, tradeId: logged.id },
		});
		expect(later).toMatchObject({ version: 1 });
		await accounts.deleteAccount({
			data: { id: account.id, confirmName: "Same minute" },
		});
	});

	it("knows a stop that the trader left out from a stop that an import does not name", async () => {
		session.userId = ALICE;
		const [account] = await db
			.insert(schema.portfolios)
			.values({ userId: ALICE, name: "Required stop", reviewTimezone: "UTC" })
			.returning({ id: schema.portfolios.id });
		const portfolioId = account.id;
		const data = { portfolioId, rules: { requireStop: true as const } };
		expect(await server.saveRiskRules({ data })).toEqual({ saved: true });
		expect(await server.saveRiskRules({ data })).toEqual({ saved: false });
		const entryDate = new Date(Date.now() + 60_000);
		const facts = {
			portfolioId,
			symbol: SYMBOL,
			side: TradeSide.Long,
			entryPrice: "100",
			quantity: "1",
		};
		const manual = { ...facts, entryDate: entryDate.toISOString() };
		const left = await tradeActions.createTrade({ data: manual });
		const kept = await tradeActions.createTrade({
			data: { ...manual, initialStopPrice: "99" },
		});
		const synced = (importHash: string, stop?: string) => ({
			...facts,
			...(stop &&
				calculateInitialRisk({
					...manual,
					initialStopPrice: stop,
					accountCurrency: "USD",
					captureSource: RiskCaptureSource.Broker,
				})),
			userId: ALICE,
			entryDate,
			importHash,
		});
		const [unnamed, named] = await db
			.insert(schema.trades)
			.values([synced("stop-unnamed"), synced("stop-named", "99")])
			.returning({ id: schema.trades.id });
		const outcomeNow = async (tradeId: number) => {
			const check = await server.getTradeRuleCheckNow({
				data: { portfolioId, tradeId },
			});
			return check?.outcomes.find(
				(item) => item.kind === RiskRuleKind.RequiredStop,
			)?.outcome;
		};

		expect(
			left.ruleCheck?.outcomes.find(
				(item) => item.kind === RiskRuleKind.RequiredStop,
			)?.outcome,
		).toBe(RuleOutcome.Violated);
		expect(await outcomeNow(left.id)).toBe(RuleOutcome.Violated);
		expect(await outcomeNow(kept.id)).toBe(RuleOutcome.Pass);
		expect(await outcomeNow(unnamed.id)).toBe(RuleOutcome.Unknown);
		expect(await outcomeNow(named.id)).toBe(RuleOutcome.Pass);
		const insights = await server.getRuleInsights({
			data: { portfolioId, timeZone: "UTC" },
		});
		expect(insights?.tallies).toEqual([
			{
				kind: RiskRuleKind.RequiredStop,
				unit: "trade",
				pass: 2,
				violated: 1,
				unknown: 1,
			},
		]);
		expect(insights?.violations.map((item) => item.tradeId)).toEqual([left.id]);
		await accounts.deleteAccount({
			data: { id: portfolioId, confirmName: "Required stop" },
		});
	});

	it("reads open positions for the save, the trade page and Insights, also from a sync", async () => {
		session.userId = ALICE;
		const [account, other] = await db
			.insert(schema.portfolios)
			.values(
				["Open positions", "Other positions"].map((name) => ({
					userId: ALICE,
					name,
					reviewTimezone: "UTC",
				})),
			)
			.returning({ id: schema.portfolios.id });
		const portfolioId = account.id;
		const rules = { noLosingAdds: true as const, maxOpenPositions: 2 };
		await server.saveRiskRules({ data: { portfolioId, rules } });
		const minute = (after: number) => new Date(Date.now() + after * 60_000);
		const row = (after: number, values = {}) => ({
			userId: ALICE,
			portfolioId,
			symbol: SYMBOL,
			side: TradeSide.Long,
			status: TradeStatus.Open,
			entryDate: minute(after),
			entryPrice: "100",
			quantity: "1",
			...values,
		});
		const partial = { ...row(2), entryPrice: "101", brokerSource: "exness" };
		await db.insert(schema.trades).values([
			row(1, { importHash: "open-1", brokerSource: "exness" }),
			// One position that the broker reports as two rows.
			{
				...partial,
				importHash: "open-2",
				status: TradeStatus.Closed,
				exitDate: minute(3),
				netPnl: "1",
			},
			{ ...partial, importHash: "open-3" },
			row(1, { portfolioId: other.id }),
			row(1, { deletedAt: new Date() }),
			row(1, { side: TradeSide.Short }),
		]);
		const kinds: string[] = [
			RiskRuleKind.LosingAdd,
			RiskRuleKind.OpenPositions,
		];

		const entryDate = minute(5).toISOString();
		const logged = await logTrade(portfolioId, entryDate, "95");
		const expected = [
			{ outcome: RuleOutcome.Violated, actual: 95 },
			{ outcome: RuleOutcome.Violated, actual: 3, limit: 2 },
		];
		const of = (check: { outcomes: { kind: string }[] } | null) =>
			check?.outcomes.filter(({ kind }) => kinds.includes(kind));
		expect(of(logged.ruleCheck)).toMatchObject(expected);
		expect(await storedCheck(logged.id)).toEqual(logged.ruleCheck);
		expect(
			of(
				await server.getTradeRuleCheckNow({
					data: { portfolioId, tradeId: logged.id },
				}),
			),
		).toEqual(of(logged.ruleCheck));
		const insights = await server.getRuleInsights({
			data: { portfolioId, timeZone: "UTC" },
		});
		expect(insights?.tallies).toMatchObject([
			{ kind: RiskRuleKind.LosingAdd, pass: 4, violated: 1, unknown: 0 },
			{ kind: RiskRuleKind.OpenPositions, pass: 4, violated: 1, unknown: 0 },
		]);
		// A second buy of the same minute, below the average.
		const again = await logTrade(portfolioId, entryDate, "90");
		expect(of(again.ruleCheck)).toMatchObject([
			{ outcome: RuleOutcome.Violated, actual: 90 },
			{ outcome: RuleOutcome.Violated, actual: 4 },
		]);
		for (const [id, confirmName] of [
			[portfolioId, "Open positions"],
			[other.id, "Other positions"],
		] as const)
			await accounts.deleteAccount({ data: { id, confirmName } });
	});

	it("makes one trade with one check for a retry with the same draft id", async () => {
		session.userId = ALICE;
		const data = {
			portfolioId: ALICE_PROP,
			entryDate: new Date(Date.now() + 60_000).toISOString(),
			symbol: SYMBOL,
			side: TradeSide.Long,
			entryPrice: "100",
			quantity: "1",
			clientDraftId: DRAFT_ID,
		};

		const first = await tradeActions.createTrade({ data });
		const retry = await tradeActions.createTrade({ data });

		expect(retry).toMatchObject({ id: first.id, duplicate: true });
		expect(retry.ruleCheck).toEqual(first.ruleCheck);
		expect(await storedCheck(first.id)).toEqual(first.ruleCheck);
		const rows = await db
			.select({ id: schema.trades.id })
			.from(schema.trades)
			.where(orm.eq(schema.trades.clientDraftId, DRAFT_ID));
		expect(rows).toHaveLength(1);
		expect(countOf(first.ruleCheck)?.outcome).not.toBe(RuleOutcome.NotSet);
	});
});
