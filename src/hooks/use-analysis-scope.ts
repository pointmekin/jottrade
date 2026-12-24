import { useMemo } from "react";
import { useAccounts } from "@/hooks/use-accounts";
import { type ScopeSearch, toTradeQuery } from "@/lib/journal-search";
import { resolvePeriod } from "@/lib/period";

/** The period resolves against the browser clock, so "this month" follows the user's timezone. */
export function useAnalysisScope(search: ScopeSearch) {
	const { activeAccount } = useAccounts();
	const portfolioId = activeAccount?.id;
	const scope = useMemo(
		() => ({
			...toTradeQuery(
				search,
				resolvePeriod({
					preset: search.period,
					from: search.dateFrom,
					to: search.dateTo,
				}),
			),
			portfolioId: portfolioId as number,
			timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
		}),
		[search, portfolioId],
	);
	return { scope, enabled: portfolioId !== undefined };
}
