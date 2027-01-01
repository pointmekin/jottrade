import { z } from "zod";

export const RiskRuleKind = {
	RequiredStop: "required_stop",
	TradeRiskAmount: "trade_risk_amount",
	TradeRiskPercent: "trade_risk_percent",
	DailyLoss: "daily_loss",
	DailyTradeCount: "daily_trade_count",
	Cooldown: "cooldown",
	LosingAdd: "losing_add",
	OpenPositions: "open_positions",
} as const;
export type RiskRuleKind = (typeof RiskRuleKind)[keyof typeof RiskRuleKind];

export const RuleOutcome = {
	Pass: "pass",
	Violated: "violated",
	Unknown: "unknown",
	NotSet: "not_set",
} as const;
export type RuleOutcome = (typeof RuleOutcome)[keyof typeof RuleOutcome];

export const ruleResultSchema = z.object({
	kind: z.enum(RiskRuleKind),
	outcome: z.enum(RuleOutcome),
	limit: z.number().nullable(),
	actual: z.number().nullable(),
	reason: z.string().nullable(),
	until: z.string().nullable(),
});
export type RuleResult = z.infer<typeof ruleResultSchema>;

export const result = (
	kind: RiskRuleKind,
	outcome: RuleOutcome,
	fields: Partial<RuleResult> = {},
): RuleResult => ({
	kind,
	outcome,
	limit: null,
	actual: null,
	reason: null,
	until: null,
	...fields,
});

export const compare = (
	kind: RiskRuleKind,
	limit: number,
	actual: number,
	isViolated: boolean,
) =>
	result(kind, isViolated ? RuleOutcome.Violated : RuleOutcome.Pass, {
		limit,
		actual,
	});
