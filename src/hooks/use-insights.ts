import { useQuery } from "@tanstack/react-query";
import { useSearch } from "@tanstack/react-router";
import { useAnalysisScope } from "@/hooks/use-analysis-scope";
import { isAccountGroup } from "@/lib/account-scope";
import { QueryKey } from "@/lib/query-keys";
import { getHabitInsights, getPerformanceInsights } from "@/server/getInsights";
import { getRuleInsights } from "@/server/riskRuleActions";
import { getStrategyPerformance } from "@/server/strategyActions";

/** The account, the days and the filters that every Insights page is about. */
export const useInsightScope = () =>
	useAnalysisScope(useSearch({ from: "/_authenticated/insights" }));

export function usePerformanceInsights() {
	const { scope, enabled } = useInsightScope();
	return useQuery({
		queryKey: [QueryKey.PerformanceInsights, scope],
		queryFn: () => getPerformanceInsights({ data: scope }),
		enabled,
	});
}

export function useHabitInsights() {
	const { scope, enabled } = useInsightScope();
	return useQuery({
		queryKey: [QueryKey.HabitInsights, scope],
		queryFn: () => getHabitInsights({ data: scope }),
		enabled,
	});
}

export function useRuleInsights() {
	const { scope, enabled } = useInsightScope();
	const { portfolioId } = scope;
	return useQuery({
		queryKey: [QueryKey.RuleInsights, scope],
		queryFn: () =>
			getRuleInsights({
				data: { ...scope, portfolioId: portfolioId as number },
			}),
		// Rules belong to one account. The page asks for it when "All accounts" is open.
		enabled: enabled && !isAccountGroup(portfolioId),
	});
}

export function useStrategyPerformance(strategyId: number) {
	const { scope, enabled } = useInsightScope();
	return useQuery({
		queryKey: [QueryKey.StrategyPerformance, scope, strategyId],
		queryFn: () => getStrategyPerformance({ data: { ...scope, strategyId } }),
		enabled,
	});
}
