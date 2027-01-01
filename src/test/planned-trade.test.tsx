// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useRulePreview } from "@/hooks/use-rule-preview";
import { formatMoney } from "@/lib/currency";
import { toDateTimeLocalValue } from "@/lib/date";
import { newPosition, type PositionTrade } from "@/lib/open-positions";
import type { OpenRisk } from "@/lib/open-risk";
import {
	evaluatePlannedTrade,
	type PlannedTrade,
	type PlannedTradeFacts,
	plannedTradeSchema,
} from "@/lib/planned-trade";
import {
	RiskRuleKind,
	type RuleContext,
	RuleOutcome,
} from "@/lib/risk-rule-evaluation";
import {
	DailyLossUnit,
	type RiskRules,
	RULES_DISCLAIMER,
} from "@/lib/risk-rules";
import { TradeSide } from "@/lib/trade";
import { RiskUnavailableReason } from "@/lib/trade-risk-schema";
import { getRuleContext } from "@/server/riskRuleActions";
import { getOpenRisk } from "@/server/tradeRiskActions";

vi.mock("@/server/riskRuleActions", () => ({ getRuleContext: vi.fn() }));
vi.mock("@/server/tradeRiskActions", () => ({ getOpenRisk: vi.fn() }));

const NOW = new Date("2026-10-09T14:00:00Z");
const ALL_RULES: Omit<RiskRules, "v"> = {
	requireStop: true,
	maxTradeRiskAmount: "500",
	maxTradeRiskPercent: "5",
	dailyLoss: { unit: DailyLossUnit.Amount, value: "300" },
	maxTradesPerDay: 3,
	cooldown: { afterLosses: 1, minutes: 30 },
	noLosingAdds: true,
	maxOpenPositions: 1,
};

/** A long that is open at the check. */
const heldLong: PositionTrade = {
	...newPosition({
		symbol: "EURUSDM",
		side: TradeSide.Long,
		entryDate: "2026-10-02T15:20:00Z",
		entryPrice: "1.2",
		quantity: "1",
	}),
	id: 1,
};

/** One lot risks $1,000. */
const planOf = (patch: Partial<PlannedTrade> = {}): PlannedTrade =>
	plannedTradeSchema.parse({
		symbol: "eurusd",
		side: TradeSide.Long,
		entryPrice: "1.1",
		quantity: "0.2",
		initialStopPrice: "1.09",
		balanceAccount: "10000",
		...patch,
	});

const contextOf = (
	rules: Omit<RiskRules, "v"> = ALL_RULES,
	facts: Partial<RuleContext> = {},
): RuleContext => ({
	currency: "USD",
	version: {
		version: 1,
		timezone: "UTC",
		dayEndsAt: 0,
		rules: { v: 1, ...rules },
	},
	dayKey: "2026-10-09",
	realizedPnl: 0,
	missingPnlCount: 0,
	enteredCount: 0,
	dayStartBalance: 10_000,
	recentClosed: [],
	positions: [],
	...facts,
});

const open = (id: number, risk: number | null, symbol = "EURUSDm") =>
	({
		id,
		symbol,
		side: TradeSide.Long,
		entryDate: "2026-10-09T12:58:00.000Z",
		quantity: 0.1,
		risk,
		unit: "lots",
	}) satisfies OpenRisk;

const check = (
	plan = planOf(),
	facts: Partial<PlannedTradeFacts> = {},
	now = NOW,
) =>
	evaluatePlannedTrade(
		plan,
		{
			context: contextOf(),
			openTrades: [],
			overall: null,
			savedSymbols: [],
			...facts,
		},
		now,
		formatMoney,
	);

const ruleOf = (answer: ReturnType<typeof check>, kind: RiskRuleKind) => {
	const rule = answer.rules?.find((item) => item.kind === kind);
	if (!rule) throw new Error(`No answer for ${kind}`);
	return rule;
};

/** The lines that "Log trade" shows for the same facts. */
async function previewLines(
	plan: PlannedTrade,
	context: RuleContext,
	openTrades: OpenRisk[],
) {
	vi.mocked(getRuleContext).mockResolvedValue(context);
	vi.mocked(getOpenRisk).mockResolvedValue(openTrades);
	const client = new QueryClient();
	const wrapper = ({ children }: { children: ReactNode }) => (
		<QueryClientProvider client={client}>{children}</QueryClientProvider>
	);
	const values = { ...plan, entryDate: toDateTimeLocalValue(NOW) };
	const { result } = renderHook(() => useRulePreview(values, 7), { wrapper });
	await waitFor(() => expect(result.current.isPending).toBe(false));
	return result.current.lines;
}

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe("planned trade", () => {
	const lossAt = (exitDate: string) => ({
		recentClosed: [{ exitDate, netPnl: -10 }],
	});
	it.each<[string, Partial<PlannedTrade>, Partial<RuleContext>, OpenRisk[]]>([
		["no open trade", {}, {}, []],
		["one open trade, under", {}, {}, [open(1, 299)]],
		["one open trade, at the limit", {}, {}, [open(1, 300)]],
		["one open trade, over", {}, {}, [open(1, 300.01)]],
		["two open trades, over together", {}, {}, [open(1, 200), open(2, 200)]],
		["an unknown open risk", {}, {}, [open(1, 200), open(2, null)]],
		["another symbol", {}, {}, [open(1, 900, "XAUUSD")]],
		["a plan that is over alone", { quantity: "0.6" }, {}, [open(1, 10)]],
		["no stop", { initialStopPrice: "" }, {}, [open(1, 10)]],
		["no balance", { balanceAccount: "" }, {}, []],
		["no rate", { symbol: "EURGBP" }, {}, []],
		["a day at its limits", {}, { realizedPnl: -300, enteredCount: 3 }, []],
		["a wait", {}, lossAt("2026-10-09T13:45:00Z"), []],
		["an add to a losing trade", {}, { positions: [heldLong] }, [open(1, 10)]],
	])(
		"equals the preview of Log trade: %s",
		async (_name, patch, facts, held) => {
			const plan = planOf(patch);
			const context = contextOf(ALL_RULES, facts);
			const { rules } = check(plan, { context, openTrades: held });
			const lines = rules?.map(({ status, sentence, ...line }) => line);
			expect(lines).toHaveLength(8);
			expect(lines).toEqual(await previewLines(plan, context, held));
		},
	);

	it("names an add to a losing trade, and the open position", () => {
		const answer = check(planOf(), {
			context: contextOf(ALL_RULES, { positions: [heldLong] }),
		});
		expect(ruleOf(answer, RiskRuleKind.LosingAdd)).toMatchObject({
			status: "Broken",
			sentence: "This adds to a losing trade: entry 1.1, average 1.2",
		});
		expect(ruleOf(answer, RiskRuleKind.OpenPositions)).toMatchObject({
			status: "Broken",
			sentence: "This is open position 2 for this symbol and side, limit 1",
		});
	});

	it.each([
		["under", [open(1, 299.99)], RuleOutcome.Pass],
		["at", [open(1, 100), open(2, 200)], RuleOutcome.Pass],
		["over", [open(1, 100), open(2, 200.01)], RuleOutcome.Violated],
	])("reads the risk together %s the limit", (_name, openTrades, outcome) => {
		const answer = check(planOf(), { openTrades });
		expect(ruleOf(answer, RiskRuleKind.TradeRiskAmount).outcome).toBe(outcome);
	});

	it.each([
		["under", { realizedPnl: -299.99, enteredCount: 1 }, "Kept"],
		["at", { realizedPnl: -300, enteredCount: 2 }, "Broken"],
	])("reads the day %s its loss limit", (_name, facts, status) => {
		const answer = check(planOf(), { context: contextOf(ALL_RULES, facts) });
		expect(ruleOf(answer, RiskRuleKind.DailyLoss).status).toBe(status);
		expect(ruleOf(answer, RiskRuleKind.DailyTradeCount).status).toBe("Kept");
	});

	it("breaks the trades per day and the wait over their limits", () => {
		const facts = { enteredCount: 3, ...lossAt("2026-10-09T13:45:00Z") };
		const answer = check(planOf(), { context: contextOf(ALL_RULES, facts) });
		expect(ruleOf(answer, RiskRuleKind.DailyTradeCount).sentence).toBe(
			"This is trade 4 today, limit 3",
		);
		expect(ruleOf(answer, RiskRuleKind.Cooldown).status).toBe("Broken");
	});

	it("names the open trades that it added, with the value and the limit", () => {
		const held = [open(1, 200), open(2, 200), open(3, 50, "XAUUSD")];
		const answer = check(planOf(), { openTrades: held });
		expect(answer.together).toEqual({ trades: held.slice(0, 2), risk: 600 });
		expect(ruleOf(answer, RiskRuleKind.TradeRiskAmount)).toMatchObject({
			status: "Broken",
			limit: 500,
			actual: 200,
			together: { actual: 600, openCount: 2 },
			sentence: "Risk is $600.00 with your open trades, limit $500.00",
		});
		expect(answer.disclaimer).toBe(RULES_DISCLAIMER);
		expect(answer.checkedAt).toBe(NOW.toISOString());
	});

	it.each<[string, Partial<PlannedTrade>, string]>([
		["stop", { initialStopPrice: "" }, RiskUnavailableReason.MissingStop],
		["rate", { symbol: "EURGBP" }, RiskUnavailableReason.MissingFx],
		["balance", { balanceAccount: "" }, "No balance recorded for risk %"],
	])("says Not known without a %s", (_name, patch, reason) => {
		const answer = check(planOf(patch));
		expect(ruleOf(answer, RiskRuleKind.TradeRiskPercent)).toMatchObject({
			status: "Not known",
			reason,
		});
		expect(answer.suggestedSize).toHaveProperty("reason");
	});

	it("says why the risk is not known, also without rules", () => {
		const context = { ...contextOf(), version: null };
		const planWith = (patch: Partial<PlannedTrade>) =>
			check(planOf(patch), { context }).plan;
		expect(planWith({}).riskReason).toBeNull();
		for (const [patch, riskReason] of [
			[{ initialStopPrice: "" }, RiskUnavailableReason.MissingStop],
			[{ symbol: "EURGBP" }, RiskUnavailableReason.MissingFx],
			[{ symbol: "ABC" }, RiskUnavailableReason.UnknownSpec],
		] as const)
			expect(planWith(patch)).toMatchObject({ risk: null, riskReason });
	});

	it("breaks the required stop when the plan has none", () => {
		expect(ruleOf(check(), RiskRuleKind.RequiredStop)).toMatchObject({
			status: "Kept",
			sentence: "This trade has a stop, as your rule needs",
		});
		const answer = check(planOf({ initialStopPrice: "" }));
		expect(ruleOf(answer, RiskRuleKind.RequiredStop)).toMatchObject({
			status: "Broken",
			sentence: "This trade has no stop, and your rule needs one",
		});
	});

	it("does not know the risk together when an open risk is unknown", () => {
		const answer = check(planOf(), { openTrades: [open(1, null)] });
		expect(answer.together.risk).toBeNull();
		for (const kind of [
			RiskRuleKind.TradeRiskAmount,
			RiskRuleKind.TradeRiskPercent,
		])
			expect(ruleOf(answer, kind)).toMatchObject({
				status: "Not known",
				reason: "The risk of your open trade in this symbol is unknown",
			});
	});

	it("suggests the size that Log trade suggests, and gives the reward", () => {
		const answer = check(planOf({ targetPrice: "1.12" }), {
			openTrades: [open(1, 100)],
		});
		// The daily loss rule breaks at $300, so $199.99 is left.
		expect(answer.suggestedSize).toEqual({ size: "0.19" });
		expect(answer.unit).toBe("lots");
		expect(answer.plan.risk).toBe(200);
		expect(answer.plan.riskPercent).toBe(2);
		expect(answer.plan.rewardRisk).toBeCloseTo(2);
	});

	it.each([
		["never had rules", { ...contextOf(), version: null }],
		["cleared its rules", contextOf({})],
	])("gives no result for an account that %s", (_name, context) => {
		const answer = check(planOf(), { context });
		expect(answer.rules).toBeNull();
		expect(answer.noRules).toBe("No rules for this account.");
		expect(answer.suggestedSize).toBeNull();
	});

	it("says Not set for a rule that is not set", () => {
		const answer = check(planOf(), {
			context: contextOf({ maxTradesPerDay: 3 }),
		});
		expect(ruleOf(answer, RiskRuleKind.DailyLoss)).toMatchObject({
			status: "Not set",
			sentence: null,
		});
	});

	it.each([
		[TradeSide.Long, "1.11", "A long needs its stop below 1.1."],
		[TradeSide.Long, "1.1", "A long needs its stop below 1.1."],
		[TradeSide.Short, "1.09", "A short needs its stop above 1.1."],
	])("refuses a %s with its stop at %s", (side, initialStopPrice, message) => {
		expect(() => check(planOf({ side, initialStopPrice }))).toThrow(message);
	});

	it("names the entry of a wrong stop, also with many decimals", () => {
		const entryPrice = "1.1000000000000001";
		expect(() =>
			check(planOf({ entryPrice, initialStopPrice: "1.2" })),
		).toThrow("A long needs its stop below 1.100000000000.");
	});

	it("starts with the saved contract, and keeps the facts of the plan", () => {
		const savedSymbols = [
			{
				id: 1,
				symbol: "ABC",
				market: "FUTURE" as const,
				sizeUnit: "CONTRACTS" as const,
				pointValue: "50",
				tickSize: null,
				quoteCurrency: "USD",
			},
		];
		const plan = {
			symbol: "abc",
			entryPrice: "100",
			initialStopPrice: "99",
			quantity: "2",
		};
		const riskWith = (patch: Partial<PlannedTrade>) =>
			check(planOf({ ...plan, ...patch }), { savedSymbols }).plan.risk;
		expect(riskWith({})).toBe(100);
		expect(riskWith({ pointValue: "10" })).toBe(20);
	});
});
