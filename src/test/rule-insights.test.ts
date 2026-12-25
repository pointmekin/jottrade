import { describe, expect, it } from "vitest";
import type { ComplianceTrade } from "@/lib/risk-rule-compliance";
import { RiskRuleKind, RuleOutcome } from "@/lib/risk-rule-evaluation";
import { evaluateRuleInsights } from "@/lib/rule-insights";
import { TradeStatus } from "@/lib/trade";

let nextId = 1;
const trade = (
	entryISO: string,
	netPnl: number,
	risk: string | null,
): ComplianceTrade => ({
	id: nextId++,
	status: TradeStatus.Closed,
	entryDate: new Date(entryISO),
	exitDate: new Date(new Date(entryISO).getTime() + 60_000),
	netPnl,
	imported: false,
	plan: {
		initialRiskAmount: risk,
		initialRiskPercent: null,
		initialRiskSnapshot: risk ? { accountCurrency: "USD" } : null,
	} as ComplianceTrade["plan"],
});

const versions = [
	{
		version: 1,
		timezone: "UTC",
		dayEndsAt: 0,
		effectiveFrom: new Date("2026-01-01T00:00:00Z"),
		rules: { v: 1 as const, maxTradeRiskAmount: "100", maxTradesPerDay: 1 },
	},
];

describe("evaluateRuleInsights", () => {
	it("gives each day its worst result, and counts the trades of a rule once", () => {
		const { days, violatedPnl } = evaluateRuleInsights(
			{
				versions,
				currency: "USD",
				cashFlows: [],
				trades: [
					trade("2026-03-02T09:00:00Z", 10, "50"),
					trade("2026-03-03T09:00:00Z", 10, null),
					trade("2026-03-04T09:00:00Z", 10, null),
					trade("2026-03-04T10:00:00Z", -30, "150"),
				],
			},
			{ from: null, to: null },
		);
		expect(days).toEqual([
			{ dayKey: "2026-03-02", outcome: RuleOutcome.Pass },
			{ dayKey: "2026-03-03", outcome: RuleOutcome.Unknown },
			{ dayKey: "2026-03-04", outcome: RuleOutcome.Violated },
		]);
		expect(violatedPnl).toEqual({
			[RiskRuleKind.TradeRiskAmount]: -30,
			[RiskRuleKind.DailyTradeCount]: -30,
		});
	});

	it("has no days without a rule", () => {
		expect(
			evaluateRuleInsights(
				{
					versions: [],
					currency: "USD",
					cashFlows: [],
					trades: [trade("2026-03-02T09:00:00Z", 10, null)],
				},
				{ from: null, to: null },
			).days,
		).toEqual([]);
	});
});
