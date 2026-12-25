import { useMemo } from "react";
import { useAccounts } from "@/hooks/use-accounts";
import { useDayClock } from "@/hooks/use-day-clock";
import { type ScopeSearch, toScopeQuery } from "@/lib/journal-search";

/** The period resolves in the browser against the trading day, so "this month" is the month of the trader. */
export function useAnalysisScope(search: ScopeSearch) {
	const { activeAccount } = useAccounts();
	const clock = useDayClock();
	const portfolioId = activeAccount?.id;
	const scope = useMemo(
		() => ({
			...toScopeQuery(search, clock),
			portfolioId: portfolioId as number,
		}),
		[search, portfolioId, clock],
	);
	return { scope, enabled: portfolioId !== undefined };
}
