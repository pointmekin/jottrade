import type { FormatMoney } from "./currency";
import { RiskRuleKind } from "./risk-rule-evaluation";
import { plural } from "./risk-rule-format";
import { DailyLossUnit, type RiskRules } from "./risk-rules";

function dailyLossText(
	{ dailyLoss }: RiskRules,
	currency: string,
	formatMoney: FormatMoney,
) {
	if (!dailyLoss) return null;
	return dailyLoss.unit === DailyLossUnit.Amount
		? formatMoney(Number(dailyLoss.value), currency)
		: `${dailyLoss.value}% of balance`;
}

const textOf = <Value>(
	value: Value | undefined,
	words: (value: Value) => string,
) => (value === undefined ? null : words(value));

/** The limit of a rule in words, or null when the rules do not set it. */
export function ruleLimitText(
	kind: RiskRuleKind,
	rules: RiskRules | null,
	currency: string,
	formatMoney: FormatMoney,
): string | null {
	if (!rules) return null;
	switch (kind) {
		case RiskRuleKind.RequiredStop:
			return textOf(rules.requireStop, () => "On every trade");
		case RiskRuleKind.TradeRiskAmount:
			return textOf(rules.maxTradeRiskAmount, (value) =>
				formatMoney(Number(value), currency),
			);
		case RiskRuleKind.TradeRiskPercent:
			return textOf(
				rules.maxTradeRiskPercent,
				(value) => `${value}% of balance`,
			);
		case RiskRuleKind.DailyLoss:
			return dailyLossText(rules, currency, formatMoney);
		case RiskRuleKind.DailyTradeCount:
			return textOf(rules.maxTradesPerDay, String);
		case RiskRuleKind.Cooldown:
			return textOf(
				rules.cooldown,
				({ minutes, afterLosses }) =>
					`${minutes} min after ${plural(afterLosses, "loss", "losses")}`,
			);
		case RiskRuleKind.LosingAdd:
			return textOf(rules.noLosingAdds, () => "On every entry");
		case RiskRuleKind.OpenPositions:
			return textOf(rules.maxOpenPositions, (value) => `${value} on each side`);
	}
}
