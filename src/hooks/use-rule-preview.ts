import { type PreviewResult, withOpenTrades } from "@/lib/combined-risk";
import { plannedRiskOf } from "@/lib/log-trade";
import type { TradeCaptureValues } from "@/lib/trade-capture";
import { useOpenRisk } from "./use-open-risk";
import { useRuleCheck } from "./use-rule-check";

/** The rule check of the form values, with the open trades of the symbol in the lines. */
export function useRulePreview(
	values: TradeCaptureValues,
	portfolioId: number | undefined,
) {
	const rule = useRuleCheck(values, portfolioId);
	const openRisk = useOpenRisk(portfolioId);
	// A closed trade holds no risk next to the open ones.
	const isOpenTrade = !values.exitPrice && Boolean(values.symbol.trim());
	const { check } = rule;
	const currency = rule.query.data?.currency;
	let lines: PreviewResult[] = check?.outcomes ?? [];
	if (isOpenTrade && currency && !openRisk.isPending)
		lines = withOpenTrades(lines, {
			values,
			risk: plannedRiskOf(values, currency),
			openTrades: openRisk.isError ? null : openRisk.data,
		});
	return {
		...rule,
		lines,
		isPending: rule.query.isPending || (isOpenTrade && openRisk.isPending),
	};
}
