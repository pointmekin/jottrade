import type { FormatMoney } from "./currency";
import { RiskRuleKind } from "./risk-rule-evaluation";
import { plural } from "./risk-rule-format";
import { DailyLossUnit, type RiskRules } from "./risk-rules";

/** The limit of a rule in words, or null when the rules do not set it. */
export function ruleLimitText(
	kind: RiskRuleKind,
	rules: RiskRules | null,
	currency: string,
	formatMoney: FormatMoney,
): string | null {
	if (!rules) return null;
	const { maxTradeRiskAmount, maxTradeRiskPercent, dailyLoss, cooldown } =
		rules;
	switch (kind) {
		case RiskRuleKind.RequiredStop:
			return rules.requireStop ? "On every trade" : null;
		case RiskRuleKind.TradeRiskAmount:
			return maxTradeRiskAmount
				? formatMoney(Number(maxTradeRiskAmount), currency)
				: null;
		case RiskRuleKind.TradeRiskPercent:
			return maxTradeRiskPercent ? `${maxTradeRiskPercent}% of balance` : null;
		case RiskRuleKind.DailyLoss:
			if (!dailyLoss) return null;
			return dailyLoss.unit === DailyLossUnit.Amount
				? formatMoney(Number(dailyLoss.value), currency)
				: `${dailyLoss.value}% of balance`;
		case RiskRuleKind.DailyTradeCount:
			return rules.maxTradesPerDay?.toString() ?? null;
		case RiskRuleKind.Cooldown:
			return cooldown
				? `${cooldown.minutes} min after ${plural(cooldown.afterLosses, "loss", "losses")}`
				: null;
	}
}
