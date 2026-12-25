import { useQuery } from "@tanstack/react-query";
import { useAccounts } from "@/hooks/use-accounts";
import { type ScopeSearch, toScopeQuery } from "@/lib/journal-search";
import { QueryKey } from "@/lib/query-keys";
import { NO_PLACE, TRADE_COUNTS_LIMIT } from "@/lib/trade-list";
import { screenClock } from "@/lib/trading-day";
import { getTradeCounts } from "@/server/getTrades";

export type CountedScope = {
	search: ScopeSearch;
	/** The active account when it is not set. */
	portfolioId?: number | null;
};

/** The number of trades in each scope, in the same order. Undefined until it is known. */
export function useTradeCounts(scopes: CountedScope[], isEnabled: boolean) {
	const { accounts, activeAccount } = useAccounts();
	const activeId = activeAccount?.id;
	const filters = scopes
		.slice(0, TRADE_COUNTS_LIMIT)
		.map(({ search, portfolioId }) => {
			const account = portfolioId
				? accounts.find(({ id }) => id === portfolioId)
				: activeAccount;
			const query = toScopeQuery(search, screenClock(account));
			return {
				...query,
				...NO_PLACE,
				portfolioId: portfolioId ?? (activeId as number),
			};
		});
	const { data } = useQuery({
		queryKey: [QueryKey.TradeCounts, filters],
		queryFn: () => getTradeCounts({ data: { filters } }),
		enabled: isEnabled && activeId !== undefined && filters.length > 0,
	});
	return data;
}
