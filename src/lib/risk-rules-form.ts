import {
	DailyLossUnit,
	type RiskRules,
	riskRulesInputSchema,
} from "./risk-rules";
import type { RuleSuggestion } from "./rule-suggestion";

export type RulesForm = {
	requireStop: boolean;
	tradeRiskAmount: string;
	tradeRiskPercent: string;
	dailyLossValue: string;
	dailyLossUnit: DailyLossUnit;
	tradesPerDay: string;
	cooldownAfterLosses: string;
	cooldownMinutes: string;
};

export const EMPTY_FORM: RulesForm = {
	requireStop: false,
	tradeRiskAmount: "",
	tradeRiskPercent: "",
	dailyLossValue: "",
	dailyLossUnit: DailyLossUnit.Amount,
	tradesPerDay: "",
	cooldownAfterLosses: "1",
	cooldownMinutes: "",
};

export const toForm = (rules: RiskRules | undefined): RulesForm => ({
	requireStop: rules?.requireStop ?? false,
	tradeRiskAmount: rules?.maxTradeRiskAmount ?? "",
	tradeRiskPercent: rules?.maxTradeRiskPercent ?? "",
	dailyLossValue: rules?.dailyLoss?.value ?? "",
	dailyLossUnit: rules?.dailyLoss?.unit ?? DailyLossUnit.Amount,
	tradesPerDay: rules?.maxTradesPerDay?.toString() ?? "",
	cooldownAfterLosses: rules?.cooldown?.afterLosses.toString() ?? "1",
	cooldownMinutes: rules?.cooldown?.minutes.toString() ?? "",
});

export const withSuggestion = (
	form: RulesForm,
	{ tradesPerDay, afterLosses, minutes, riskAmount }: RuleSuggestion,
): RulesForm => ({
	...form,
	tradesPerDay: tradesPerDay?.toString() ?? form.tradesPerDay,
	cooldownAfterLosses: afterLosses?.toString() ?? form.cooldownAfterLosses,
	cooldownMinutes: minutes?.toString() ?? form.cooldownMinutes,
	tradeRiskAmount: riskAmount?.toString() ?? form.tradeRiskAmount,
});

const filled = (value: string) => value.trim() || undefined;

export function toInput(form: RulesForm) {
	return riskRulesInputSchema.safeParse({
		requireStop: form.requireStop || undefined,
		maxTradeRiskAmount: filled(form.tradeRiskAmount),
		maxTradeRiskPercent: filled(form.tradeRiskPercent),
		dailyLoss: filled(form.dailyLossValue) && {
			unit: form.dailyLossUnit,
			value: form.dailyLossValue.trim(),
		},
		maxTradesPerDay: filled(form.tradesPerDay) && Number(form.tradesPerDay),
		cooldown: filled(form.cooldownMinutes) && {
			afterLosses: Number(form.cooldownAfterLosses || 1),
			minutes: Number(form.cooldownMinutes),
		},
	});
}
