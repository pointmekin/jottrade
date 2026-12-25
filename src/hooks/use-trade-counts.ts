import { useQuery } from "@tanstack/react-query";
import { useAccounts } from "@/hooks/use-accounts";
import { useDayClock } from "@/hooks/use-day-clock";
import type { AccountScope } from "@/lib/account-scope";
import { type ScopeSearch, toScopeQuery } from "@/lib/journal-search";
import { QueryKey } from "@/lib/query-keys";
import { NO_PLACE, TRADE_COUNTS_LIMIT } from "@/lib/trade-list";
import { screenClock } from "@/lib/trading-day";
import { getTradeCounts } from "@/server/getTrades";

export type CountedScope = {
	search: ScopeSearch;
	/** The active account, or "All accounts", when it is not set. */
	portfolioId?: number | null;
};

/** The number of trades in each scope, in the same order. Undefined until it is known. */
export function useTradeCounts(scopes: CountedScope[], isEnabled: boolean) {
	const { accounts, scopeId } = useAccounts();
	const activeClock = useDayClock();
	const filters = scopes
		.slice(0, TRADE_COUNTS_LIMIT)
		.map(({ search, portfolioId }) => {
			const clock = portfolioId
				? screenClock(accounts.find(({ id }) => id === portfolioId))
				: activeClock;
			const counted = portfolioId ?? (scopeId as AccountScope);
			return {
				...toScopeQuery(search, clock, counted),
				...NO_PLACE,
				portfolioId: counted,
			};
		});
	const { data } = useQuery({
		queryKey: [QueryKey.TradeCounts, filters],
		queryFn: () => getTradeCounts({ data: { filters } }),
		enabled: isEnabled && scopeId !== undefined && filters.length > 0,
	});
	return data;
}
