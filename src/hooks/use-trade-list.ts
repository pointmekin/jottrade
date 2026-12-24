import { useQuery } from "@tanstack/react-query";
import { useAccounts } from "@/hooks/use-accounts";
import {
	type JournalSearch,
	toSelection,
	toTradeQuery,
} from "@/lib/journal-search";
import { resolvePeriod } from "@/lib/period";
import { QueryKey } from "@/lib/query-keys";
import { NO_PLACE } from "@/lib/trade-list";
import { getTrades } from "@/server/getTrades";

export type TradeListData = Awaited<ReturnType<typeof getTrades>>;

/** One page of the Trades list, in the scope and the order of the address. */
export function useTradeList(search: JournalSearch) {
	const accounts = useAccounts();
	const { activeAccount } = accounts;
	const portfolioId = activeAccount?.id;
	const query = toTradeQuery(search, resolvePeriod(toSelection(search)));
	const list = useQuery({
		queryKey: [QueryKey.Trades, portfolioId, query],
		queryFn: () =>
			getTrades({ data: { ...query, portfolioId: portfolioId as number } }),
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
		account: activeAccount,
		isError,
		isFetching: list.isFetching || accounts.isFetching,
		isLoading: !isError && (accounts.isLoading || list.isPending),
		retry: () => (accounts.isError ? accounts.refetch() : list.refetch()),
	};
}
