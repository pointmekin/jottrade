import { describe, expect, it } from "vitest";
import { formatMoney } from "@/lib/currency";
import {
	type ComplianceTrade,
	evaluateCompliance,
} from "@/lib/risk-rule-compliance";
import {
	evaluateEntry,
	RiskRuleKind,
	type RuleContext,
	RuleOutcome,
	type RulePlan,
	ruleCheckSchema,
} from "@/lib/risk-rule-evaluation";
import type { RiskRules } from "@/lib/risk-rules";
import { ruleOutcomeText } from "@/lib/rule-check-text";
import { TradeStatus } from "@/lib/trade";
import {
	RiskCaptureSource,
	RiskUnavailableReason,
} from "@/lib/trade-risk-schema";

const AT = new Date("2026-03-02T10:00:00Z");
const version = (rules: Omit<RiskRules, "v">) => ({
	version: 1,
	rules: { v: 1 as const, ...rules },
	timezone: "UTC",
	dayEndsAt: 0,
});
const contextOf = (rules: Omit<RiskRules, "v">): RuleContext => ({
	currency: "USD",
	version: version(rules),
	dayKey: "2026-03-02",
	realizedPnl: 0,
	missingPnlCount: 0,
	enteredCount: 0,
	dayStartBalance: null,
	recentClosed: [],
});
const planOf = (
	stop: string | null,
	captureSource: RiskCaptureSource | null,
	hasRisk = true,
): RulePlan => ({
	initialStopPrice: stop,
	initialRiskAmount: null,
	initialRiskPercent: null,
	initialRiskSnapshot: captureSource && {
		accountCurrency: "USD",
		captureSource,
		unavailableReason: hasRisk ? null : RiskUnavailableReason.MissingFx,
	},
});
const stopRule = (
	plan: RulePlan | null,
	rules = { requireStop: true } as const,
) =>
	evaluateEntry(contextOf(rules), { entryDate: AT, plan, exit: null })
		.outcomes[0];

describe("required stop", () => {
	it.each([
		RiskCaptureSource.Manual,
		RiskCaptureSource.Calculator,
		RiskCaptureSource.Command,
	])("is broken when the trader left the stop out: %s", (source) => {
		expect(stopRule(planOf(null, source))).toMatchObject({
			kind: RiskRuleKind.RequiredStop,
			outcome: RuleOutcome.Violated,
			reason: null,
		});
	});

	it.each([null, RiskCaptureSource.Broker, RiskCaptureSource.LegacyAttested])(
		"is not known when no one asked for the stop: %s",
		(source) => {
			expect(stopRule(planOf(null, source))).toMatchObject({
				outcome: RuleOutcome.Unknown,
				reason: "No record of a stop at entry",
			});
		},
	);

	it("is kept with a stop, also when its risk is not known", () => {
		for (const plan of [
			planOf("99", RiskCaptureSource.Manual, false),
			planOf("99", RiskCaptureSource.Broker),
			planOf("99", null),
		])
			expect(stopRule(plan).outcome).toBe(RuleOutcome.Pass);
	});

	it("is not known when the plan cannot be read", () => {
		expect(stopRule(null).outcome).toBe(RuleOutcome.Unknown);
	});

	it("is not set in rules from before it", () => {
		const { outcomes } = evaluateEntry(contextOf({ maxTradesPerDay: 3 }), {
			entryDate: AT,
			plan: planOf(null, RiskCaptureSource.Manual),
			exit: null,
		});
		expect(outcomes[0].outcome).toBe(RuleOutcome.NotSet);
	});

	it("reads a check that was stored before it with no change", () => {
		const stored = {
			v: 1,
			version: 1,
			timezone: "UTC",
			dayKey: "2026-03-02",
			outcomes: [
				{
					kind: RiskRuleKind.DailyTradeCount,
					outcome: RuleOutcome.Violated,
					limit: 3,
					actual: 4,
					reason: null,
					until: null,
				},
			],
			evaluatedAt: AT.toISOString(),
			captureSource: RiskCaptureSource.Manual,
			acknowledged: true,
			note: null,
			reason: null,
		};
		const check = ruleCheckSchema.parse(stored);
		expect(check).toEqual(stored);
		expect(ruleOutcomeText(check.outcomes, "USD", "UTC", formatMoney)).toBe(
			"Trades per day: 4 of 3 · Violated",
		);
	});

	it("counts each trade, and never a missing fact as kept", () => {
		const trade = (id: number, plan: RulePlan): ComplianceTrade => ({
			id,
			status: TradeStatus.Open,
			entryDate: AT,
			exitDate: null,
			netPnl: null,
			imported: plan.initialRiskSnapshot === null,
			plan,
		});
		const { tallies, violations } = evaluateCompliance(
			{
				versions: [
					{
						...version({ requireStop: true }),
						effectiveFrom: new Date("2026-01-01T00:00:00Z"),
					},
				],
				currency: "USD",
				cashFlows: [],
				trades: [
					trade(1, planOf(null, RiskCaptureSource.Manual)),
					trade(2, planOf("99", RiskCaptureSource.Manual)),
					trade(3, planOf(null, null)),
				],
			},
			{ from: null, to: null },
		);
		expect(tallies).toMatchObject([{ pass: 1, violated: 1, unknown: 1 }]);
		expect(violations.map((item) => item.tradeId)).toEqual([1]);
	});
});
