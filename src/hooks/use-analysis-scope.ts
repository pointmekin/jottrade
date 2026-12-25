import { useMemo } from "react";
import { useAccounts } from "@/hooks/use-accounts";
import { useDayClock } from "@/hooks/use-day-clock";
import type { AccountScope } from "@/lib/account-scope";
import { type ScopeSearch, toScopeQuery } from "@/lib/journal-search";

/** The period resolves in the browser against the trading day, so "this month" is the month of the trader. */
export function useAnalysisScope(search: ScopeSearch) {
	const { scopeId } = useAccounts();
	const clock = useDayClock();
	const scope = useMemo(
		() => ({
			...toScopeQuery(search, clock, scopeId),
			portfolioId: scopeId as AccountScope,
		}),
		[search, scopeId, clock],
	);
	return { scope, enabled: scopeId !== undefined };
}
