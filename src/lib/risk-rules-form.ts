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
	openPositions: string;
	noLosingAdds: boolean;
};

/** The boxes of the form. Each other field is text. */
export type RulesFormBox = "requireStop" | "noLosingAdds";

export const EMPTY_FORM: RulesForm = {
	requireStop: false,
	tradeRiskAmount: "",
	tradeRiskPercent: "",
	dailyLossValue: "",
	dailyLossUnit: DailyLossUnit.Amount,
	tradesPerDay: "",
	cooldownAfterLosses: "1",
	cooldownMinutes: "",
	openPositions: "",
	noLosingAdds: false,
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
	openPositions: rules?.maxOpenPositions?.toString() ?? "",
	noLosingAdds: rules?.noLosingAdds ?? false,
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
		noLosingAdds: form.noLosingAdds || undefined,
		maxOpenPositions: filled(form.openPositions) && Number(form.openPositions),
	});
}
