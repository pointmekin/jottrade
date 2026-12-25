import { useQuery } from "@tanstack/react-query";
import { useAccounts } from "@/hooks/use-accounts";
import { useDayClock } from "@/hooks/use-day-clock";
import type { AccountScope } from "@/lib/account-scope";
import { type JournalSearch, toScopeQuery } from "@/lib/journal-search";
import { QueryKey } from "@/lib/query-keys";
import { NO_PLACE } from "@/lib/trade-list";
import { getTrades } from "@/server/getTrades";

export type TradeListData = Awaited<ReturnType<typeof getTrades>>;

/** One page of the Trades list, in the scope and the order of the address. */
export function useTradeList(search: JournalSearch) {
	const accounts = useAccounts();
	const { scopeId: portfolioId } = accounts;
	const clock = useDayClock();
	const query = toScopeQuery(search, clock, portfolioId);
	const list = useQuery({
		queryKey: [QueryKey.Trades, portfolioId, query],
		queryFn: () =>
			getTrades({
				data: { ...query, portfolioId: portfolioId as AccountScope },
			}),
		enabled: portfolioId !== undefined,
	});
	// A retry without data is pending again. The error stays until the answer, so Retry keeps its place and focus.
	const isRetrying = list.isPending && list.errorUpdateCount > 0;
	const isError = accounts.isError || list.isError || isRetrying;
	return {
		data: list.data,
		filter:
			portfolioId === undefined
				? undefined
				: { ...query, ...NO_PLACE, portfolioId },
		isError,
		isFetching: list.isFetching || accounts.isFetching,
		isLoading: !isError && (accounts.isLoading || list.isPending),
		retry: () => (accounts.isError ? accounts.refetch() : list.refetch()),
	};
}
