import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { AiConnection } from "@/ai/connections";
import { withOpenTrades } from "@/lib/combined-risk";
import { plannedRiskOf } from "@/lib/log-trade";
import { evaluateEntry, RiskRuleKind } from "@/lib/risk-rule-evaluation";
import { RULE_LABEL } from "@/lib/risk-rule-format";
import { RULES_DISCLAIMER } from "@/lib/risk-rules";
import { RULE_KEPT_TEXT } from "@/lib/rule-check-text";
import { ruleEntryOf } from "@/lib/rule-entry";
import { TradeSide, TradeStatus } from "@/lib/trade";
import type { TradeCaptureValues } from "@/lib/trade-capture";
import { calculateInitialRisk } from "@/lib/trade-risk";
import { askServer } from "./ai-request";
import { contentOfDatabase } from "./database-content";

// Runs in `npm run verify` on the seeded database. It compares each answer with the facts that "Log trade" reads.
const verifyUrl = process.env.VERIFY_DATABASE_URL;

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({ requireUserId: async () => session.userId }));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

const ALICE = "seed-alice";
const SYNCED_AT = new Date("2026-03-04T03:00:00Z");
const OPENED_AT = new Date("2026-03-03T03:00:00Z");
/** One lot risks $1,000. The open trade risks $200. */
const PLAN = {
	symbol: "eurusd",
	side: TradeSide.Long,
	entryPrice: 1.1,
	size: 0.2,
	stop: 1.09,
	balance: 10_000,
};

type Rule = Record<string, unknown> & { rule: string; result: string };

describe.skipIf(!verifyUrl)("check_trade", () => {
	let db: typeof import("@/db").db;
	let schema: typeof import("@/db/schema");
	let connection: AiConnection;
	let ruled = 0;
	let bare = 0;

	const call = async (question: object) => {
		const { content, isError } = await askServer(connection, "tools/call", {
			name: "check_trade",
			arguments: { account: ruled, ...PLAN, ...question },
		});
		return { text: content[0].text as string, isError: isError === true };
	};
	const ask = async (question: object = {}) => {
		const { text, isError } = await call(question);
		expect(isError, text).toBe(false);
		return JSON.parse(text);
	};
	const ruleOf = (answer: { rules: Rule[] }, kind: RiskRuleKind) =>
		answer.rules.find(({ rule }) => rule === RULE_LABEL[kind]);
	const openTrade = (symbol: string, initialStopPrice: string) => {
		const held = {
			symbol,
			side: TradeSide.Long,
			entryPrice: "1.1",
			quantity: "0.2",
		};
		return {
			...held,
			...calculateInitialRisk({
				...held,
				entryDate: OPENED_AT.toISOString(),
				initialStopPrice,
				accountCurrency: "USD",
			}),
			userId: ALICE,
			portfolioId: ruled,
			status: TradeStatus.Open,
			entryDate: OPENED_AT,
		};
	};

	beforeAll(async () => {
		expect(process.env.DATABASE_URL).toBe(verifyUrl);
		session.userId = ALICE;
		({ db } = await import("@/db"));
		schema = await import("@/db/schema");
		const accounts = await db
			.insert(schema.portfolios)
			.values([
				{
					userId: ALICE,
					name: "AI check fixture",
					currency: "USD",
					reviewTimezone: "UTC",
					startingBalance: "10000",
				},
				{ userId: ALICE, name: "AI check, no rules", currency: "USD" },
			])
			.returning({ id: schema.portfolios.id });
		[ruled, bare] = accounts.map(({ id }) => id);
		await db.insert(schema.riskRuleVersions).values({
			userId: ALICE,
			portfolioId: ruled,
			version: 1,
			rules: {
				v: 1,
				requireStop: true,
				maxTradeRiskAmount: "500",
				maxTradeRiskPercent: "5",
				maxTradesPerDay: 2,
				cooldown: { afterLosses: 1, minutes: 30 },
			},
			timezone: "UTC",
			effectiveFrom: new Date("2026-01-01T00:00:00Z"),
		});
		await db.insert(schema.brokerConnections).values({
			userId: ALICE,
			portfolioId: ruled,
			externalAccountId: "check-trade-test",
			encryptedKey: "invented",
			keyHint: "test",
			lastSyncedAt: SYNCED_AT,
		});
		await db
			.insert(schema.trades)
			.values([openTrade("EURUSD", "1.09"), openTrade("GBPUSD", "")]);
		const { createConnection } = await import("@/ai/connections");
		const facts = { userId: ALICE, timeZone: "UTC", readsNotes: false };
		connection = {
			...facts,
			id: await createConnection({
				...facts,
				clientId: "test-tool",
				name: "Test tool",
				accountIds: [ruled, bare],
			}),
		};
	});

	afterAll(async () => {
		for (const id of [ruled, bare])
			if (id)
				await db.delete(schema.portfolios).where(eq(schema.portfolios.id, id));
		if (connection)
			await db
				.delete(schema.aiConnections)
				.where(eq(schema.aiConnections.id, connection.id));
	});

	it.each([
		["under the limit", {}],
		["at the limit", { size: 0.3 }],
		["over the limit with the open trade", { size: 0.31 }],
		["over the limit alone", { size: 0.6 }],
		["no stop", { stop: undefined }],
		["no balance", { balance: undefined }],
		["no rate", { symbol: "EURGBP" }],
		["an open trade with no known risk", { symbol: "GBPUSD" }],
	])("gives each rule as Log trade does: %s", async (_name, patch) => {
		const { getRuleContext } = await import("@/server/riskRuleActions");
		const { getOpenRisk } = await import("@/server/tradeRiskActions");
		const answer = await ask(patch);
		const plan = { ...PLAN, ...patch };
		const values: TradeCaptureValues = {
			symbol: plan.symbol.toUpperCase(),
			side: plan.side,
			entryDate: answer.checkedAt,
			entryPrice: String(plan.entryPrice),
			quantity: String(plan.size),
			initialStopPrice: plan.stop ? String(plan.stop) : "",
			balanceAccount: plan.balance ? String(plan.balance) : "",
		};
		const context = await getRuleContext({
			data: { portfolioId: ruled, entryDate: answer.checkedAt },
		});
		const lines = withOpenTrades(
			evaluateEntry(context, ruleEntryOf(values, "USD")).outcomes,
			{
				values,
				risk: plannedRiskOf(values, "USD"),
				openTrades: await getOpenRisk({ data: { portfolioId: ruled } }),
			},
		);
		// Every rule that exists, so a new one cannot stay out of the answer.
		expect(lines.map(({ kind }) => kind).sort()).toEqual(
			Object.values(RiskRuleKind).sort(),
		);
		expect(
			answer.rules.map(({ rule, result, reason }: Rule) => [
				rule,
				result,
				reason ?? null,
			]),
		).toEqual(
			lines.map(({ kind, outcome, reason }) => [
				RULE_LABEL[kind],
				RULE_KEPT_TEXT[outcome],
				reason,
			]),
		);
	});

	it("names the open trade, the sum, the time and the last sync", async () => {
		const answer = await ask({ size: 0.31, target: 1.12 });
		expect(answer).toMatchObject({
			account: { id: ruled, name: "AI check fixture" },
			currency: "USD",
			period: { name: "Now", timeZone: "UTC" },
			lastSync: {
				at: SYNCED_AT.toISOString(),
				old: expect.stringContaining("The last sync is old"),
			},
			plan: {
				symbol: "EURUSD",
				side: "Long",
				size: "0.31 lots",
				contract: "100,000 USD a point, in lots",
				risk: 310,
				riskPercentOfBalance: 3.1,
				rewardToRisk: 2,
			},
			withOpenTrades: {
				openTrades: [{ symbol: "EURUSD", size: "0.2 lots", risk: 200 }],
				riskWithThePlan: 510,
			},
			largestSizeInsideLossLimits: "0.30 lots",
		});
		expect(Date.now() - Date.parse(answer.checkedAt)).toBeLessThan(60_000);
		expect(ruleOf(answer, RiskRuleKind.TradeRiskAmount)).toEqual({
			rule: "Risk per trade",
			result: "Broken",
			says: "Risk is $510.00 with your open trade, limit $500.00",
			value: 310,
			valueWithOpenTrades: 510,
			limit: 500,
		});
		expect(ruleOf(answer, RiskRuleKind.Cooldown)).toEqual({
			rule: "Cooldown",
			result: "Kept",
			says: "Cooldown after 1 loss: no wait",
			waitMinutes: 30,
			afterLosses: 1,
		});
		expect(ruleOf(answer, RiskRuleKind.DailyLoss)).toEqual({
			rule: "Daily loss",
			result: "Not set",
		});
	});

	it.each([
		["stop", { stop: undefined }, "No initial stop recorded"],
		[
			"rate",
			{ symbol: "EURGBP" },
			"An entry quote-to-account FX rate is required",
		],
	])(
		"says Not known without a %s, with and without rules",
		async (_name, patch, reason) => {
			const answer = await ask(patch);
			for (const kind of [
				RiskRuleKind.TradeRiskAmount,
				RiskRuleKind.TradeRiskPercent,
			])
				expect(ruleOf(answer, kind)).toMatchObject({
					result: "Not known",
					reason,
				});
			const unknown = { risk: "Not known", whyRiskNotKnown: reason };
			expect(answer.plan).toMatchObject(unknown);
			expect(answer.withOpenTrades).toMatchObject({
				riskWithThePlan: "Not known",
				whyNotKnown: reason,
			});
			expect((await ask({ ...patch, account: bare })).plan).toMatchObject(
				unknown,
			);
		},
	);

	it("says Not known for the share of a balance that is missing", async () => {
		const answer = await ask({ balance: undefined });
		expect(ruleOf(answer, RiskRuleKind.TradeRiskPercent)).toMatchObject({
			result: "Not known",
			reason: "No balance recorded for risk %",
			limit: 5,
		});
		expect(answer.plan).toMatchObject({
			risk: 200,
			riskPercentOfBalance: "Not known",
			whyPercentNotKnown: "No balance in the plan",
		});
	});

	it("does not know the risk together when an open trade has no known risk", async () => {
		const answer = await ask({ symbol: "GBPUSD" });
		expect(answer.withOpenTrades).toMatchObject({
			openTrades: [{ risk: "Not known" }],
			riskWithThePlan: "Not known",
			whyNotKnown: "The risk of an open trade in this symbol is unknown",
		});
	});

	it("says that an account has no rules", async () => {
		const answer = await ask({ account: bare });
		expect(answer).toMatchObject({
			rules: "No rules for this account.",
			largestSizeInsideLossLimits: "The trader set no loss limit.",
			lastSync: expect.stringContaining("No broker connection"),
			withOpenTrades: { openTrades: [], riskWithThePlan: 200 },
		});
	});

	it("refuses an input with an unknown name, so a stop cannot be lost", async () => {
		const answer = await call({ ...PLAN, stopPrice: 1.09 });
		expect(answer.isError).toBe(true);
		expect(answer.text).toContain("stopPrice");
	});

	it("refuses a stop on the wrong side with the words of Log trade", async () => {
		expect(await call({ stop: 1.11 })).toEqual({
			isError: true,
			text: "A long needs its stop below 1.1.",
		});
		expect(await call({ side: TradeSide.Short })).toEqual({
			isError: true,
			text: "A short needs its stop above 1.1.",
		});
	});

	it("takes a stock with its currency, and a very small price", async () => {
		const stock = { symbol: "ABC", entryPrice: 100, stop: 99, size: 10 };
		expect((await ask(stock)).plan).toMatchObject({
			contract: expect.stringContaining("`market` STOCK and `quoteCurrency`"),
			whyRiskNotKnown: "Confirm units and quote currency",
		});
		const known = { ...stock, quoteCurrency: "usd", market: "STOCK" };
		expect((await ask(known)).plan).toMatchObject({
			size: "10 shares",
			contract: "Stock or fund, 1 USD a point, in shares",
			risk: 10,
		});
		const small = { ...known, entryPrice: 2e-7, stop: 1e-7, size: 1e9 };
		expect((await ask(small)).plan.risk).toBe(100);
	});

	it("asks for the money of a point, and does not count 1 in silence", async () => {
		const silver = {
			symbol: "XAGUSD",
			entryPrice: 30,
			stop: 29.5,
			size: 1,
			quoteCurrency: "USD",
		};
		for (const contract of [
			{},
			{ market: "CFD", sizeUnit: "LOTS" },
			{ pointValue: 5000 },
			{ market: "CFD", pointValue: 5000 },
		])
			expect(await call({ ...silver, ...contract })).toEqual({
				isError: true,
				text: expect.stringContaining("Give the whole contract"),
			});
		const answer = await ask({
			...silver,
			market: "CFD",
			sizeUnit: "LOTS",
			pointValue: 5000,
		});
		expect(answer.plan).toMatchObject({
			contract: "CFD, 5,000 USD a point, in lots",
			risk: 2500,
		});
		expect(ruleOf(answer, RiskRuleKind.TradeRiskAmount)).toMatchObject({
			result: "Broken",
		});
	});

	it("refuses another contract for a symbol that it knows", async () => {
		for (const contract of [
			{ sizeUnit: "UNITS" },
			{ pointValue: 1 },
			{ quoteCurrency: "EUR" },
		])
			expect(await call(contract)).toEqual({
				isError: true,
				text: expect.stringContaining(
					"JotTrade knows EURUSD: 100,000 USD a point, in lots.",
				),
			});
		const same = {
			sizeUnit: "LOTS",
			pointValue: 100_000,
			quoteCurrency: "usd",
		};
		expect((await ask(same)).plan.risk).toBe(200);
	});

	it("does not mix a stock with the future of the same name", async () => {
		const plan = { symbol: "CL", entryPrice: 100, stop: 99, size: 10 };
		expect((await ask(plan)).plan).toMatchObject({
			contract: "Future, 1,000 USD a point, in contracts",
			risk: 10_000,
		});
		const stock = { ...plan, market: "STOCK", quoteCurrency: "USD" };
		expect((await ask(stock)).plan).toMatchObject({
			contract: "Stock or fund, 1 USD a point, in shares",
			risk: 10,
		});
		for (const patch of [{ sizeUnit: "LOTS" }, { quoteCurrency: undefined }])
			expect(await call({ ...stock, ...patch })).toEqual({
				isError: true,
				text: expect.stringContaining("Give the whole contract"),
			});
	});

	it("uses the contract that the trader saved", async () => {
		const symbol = "CHECKTEST";
		await db.insert(schema.savedSymbols).values({
			userId: ALICE,
			symbol,
			market: "FUTURE",
			sizeUnit: "CONTRACTS",
			pointValue: "50",
			quoteCurrency: "USD",
		});
		try {
			const plan = { symbol, entryPrice: 100, stop: 99, size: 2 };
			expect((await ask(plan)).plan).toMatchObject({
				size: "2 contracts",
				contract: "Future, 50 USD a point, in contracts",
				risk: 100,
			});
			const other = { ...plan, sizeUnit: "LOTS", quoteCurrency: "USD" };
			expect((await call(other)).text).toContain("Give the whole contract");
		} finally {
			await db
				.delete(schema.savedSymbols)
				.where(eq(schema.savedSymbols.symbol, symbol));
		}
	});

	it("has the disclaimer, and never calls the trade good or safe", async () => {
		for (const question of [{}, { size: 0.6 }, { account: bare }]) {
			const { text } = await call(question);
			expect(text).toContain(RULES_DISCLAIMER);
			expect(text).not.toMatch(/\b(good|safe|fine|recommend\w*)\b/i);
		}
	});

	it("writes nothing in any table", async () => {
		const before = await contentOfDatabase(db);
		expect(Object.keys(before)).toEqual(
			expect.arrayContaining(["trades", "trade_executions", "ai_connections"]),
		);
		await ask();
		await ask({ size: 0.6 });
		await ask({ account: bare });
		expect((await call({ stop: 1.11 })).isError).toBe(true);
		expect(await contentOfDatabase(db)).toEqual(before);
	});
});
