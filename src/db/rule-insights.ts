import { loadComplianceHistory } from "@/db/risk-rule-compliance";
import { loadRiskRules } from "@/db/risk-rules";
import {
	type AccountAnalysisScope,
	isTradeAttributeFiltered,
	toDateRange,
} from "@/lib/analysis-scope";
import { evaluateRuleInsights } from "@/lib/rule-insights";

/** The checks of the period, and the limits set now. Null when the account has no rule version. */
export async function loadRuleInsights(
	userId: string,
	scope: AccountAnalysisScope,
) {
	const [history, { current }] = await Promise.all([
		loadComplianceHistory(userId, scope.portfolioId),
		loadRiskRules(userId, scope.portfolioId),
	]);
	if (!history) return null;
	return {
		...evaluateRuleInsights(history, toDateRange(scope)),
		currentRules: current?.rules ?? null,
		scopeIgnored: isTradeAttributeFiltered(scope),
	};
}
