import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useDayClock } from "@/hooks/use-day-clock";
import { type AccountScope, isAccountGroup } from "@/lib/account-scope";
import { toScopeQuery } from "@/lib/journal-search";
import { QueryKey } from "@/lib/query-keys";
import { type TradeListSearch, tradeListOf } from "@/lib/trade-list";
import { getTradeNeighbours } from "@/server/getTrades";

/** The trades around this one in the list it was opened from. No data for a trade opened without a list. */
export function useTradeNeighbours(
	portfolioId: AccountScope | undefined,
	id: number,
	search: TradeListSearch,
) {
	const clock = useDayClock(
		isAccountGroup(portfolioId) ? undefined : portfolioId,
	);
	const list = tradeListOf(search);
	const query =
		list &&
		toScopeQuery(
			// The page is not part of the order. In the key it would read the same neighbours again.
			{ ...list, page: undefined },
			clock,
			portfolioId,
		);
	return useQuery({
		queryKey: [QueryKey.TradeNeighbours, portfolioId, id, query],
		queryFn: () =>
			getTradeNeighbours({
				data: { ...query, portfolioId: portfolioId as AccountScope, id },
			}),
		enabled: query !== null && portfolioId !== undefined && id > 0,
		placeholderData: query ? keepPreviousData : undefined,
		// Read once on arrival. An edit can move the trade out of the filter, and the arrows must still work.
		staleTime: Number.POSITIVE_INFINITY,
		gcTime: 0,
	});
}
