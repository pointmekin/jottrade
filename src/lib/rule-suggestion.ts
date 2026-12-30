import { z } from "zod";
import type { FormatMoney } from "./currency";
import { plural } from "./risk-rule-format";
import type { RiskRules } from "./risk-rules";

/** The values that "Make it a rule" puts in the form of Trading rules. A bad value is left out. */
export const ruleSuggestionSchema = z.object({
	tradesPerDay: z.number().int().min(1).max(100).optional().catch(undefined),
	afterLosses: z.number().int().min(1).max(10).optional().catch(undefined),
	minutes: z.number().int().min(1).max(1440).optional().catch(undefined),
	riskAmount: z.number().positive().finite().optional().catch(undefined),
});

export type RuleSuggestion = z.infer<typeof ruleSuggestionSchema>;

export const hasSuggestion = (suggestion: RuleSuggestion) =>
	Object.values(suggestion).some((value) => value !== undefined);

/** Leaves out each value that a saved limit already meets, so a suggestion never makes a saved limit looser. */
export function stricterThanSaved(
	{ tradesPerDay, afterLosses, minutes, riskAmount }: RuleSuggestion,
	saved: RiskRules | undefined,
): RuleSuggestion {
	const below = (value?: number, limit: number | string = Infinity) =>
		value !== undefined && value < Number(limit) ? value : undefined;
	return {
		tradesPerDay: below(tradesPerDay, saved?.maxTradesPerDay),
		riskAmount: below(riskAmount, saved?.maxTradeRiskAmount),
		afterLosses: below(afterLosses, saved?.cooldown?.afterLosses),
		minutes:
			minutes !== undefined && minutes > (saved?.cooldown?.minutes ?? 0)
				? minutes
				: undefined,
	};
}

/** The saved limit that already does what the suggestion asks for. Null when a suggestion is stricter. */
export function savedRuleText(
	suggestion: RuleSuggestion,
	saved: RiskRules,
	currency: string,
	formatMoney: FormatMoney,
): string | null {
	if (hasSuggestion(stricterThanSaved(suggestion, saved))) return null;
	const { cooldown, maxTradesPerDay, maxTradeRiskAmount } = saved;
	if (suggestion.tradesPerDay !== undefined && maxTradesPerDay)
		return `Your rule: ${plural(maxTradesPerDay, "trade")} a day.`;
	if (suggestion.minutes !== undefined && cooldown)
		return `Your rule: wait ${cooldown.minutes} min after ${plural(cooldown.afterLosses, "loss", "losses")} in a row.`;
	if (suggestion.riskAmount !== undefined && maxTradeRiskAmount)
		return `Your rule: ${formatMoney(Number(maxTradeRiskAmount), currency)} at risk per trade.`;
	return null;
}
