import {
	hashKey,
	queryOptions,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { useAccounts } from "@/hooks/use-accounts";
import { useDayClock } from "@/hooks/use-day-clock";
import type { AccountScope } from "@/lib/account-scope";
import { type JournalSearch, toScopeQuery } from "@/lib/journal-search";
import { QueryKey } from "@/lib/query-keys";
import { NO_PLACE } from "@/lib/trade-list";
import { type TradeSort, tradeSortSchema } from "@/lib/trade-sort";
import { getTrades } from "@/server/getTrades";

type ListQuery = ReturnType<typeof toScopeQuery>;

/** One page, with the order that its rows have. */
const pageOptions = (scopeId: AccountScope | undefined, query: ListQuery) =>
	queryOptions({
		queryKey: [QueryKey.Trades, scopeId, query] as const,
		queryFn: async () => ({
			...(await getTrades({
				data: { ...query, portfolioId: scopeId as AccountScope },
			})),
			sort: tradeSortSchema.parse(query),
		}),
	});

const listKey = (scopeId: AccountScope | undefined, query: ListQuery) =>
	hashKey([scopeId, { ...query, ...NO_PLACE }]);

export type TradeListData = Awaited<ReturnType<typeof getTrades>> & {
	sort: TradeSort;
};

/** One page of the Trades list, in the scope and the order of the address. */
export function useTradeList(search: JournalSearch) {
	const queryClient = useQueryClient();
	const accounts = useAccounts();
	const { scopeId: portfolioId } = accounts;
	const clock = useDayClock();
	const query = toScopeQuery(search, clock, portfolioId);
	const list = useQuery({
		...pageOptions(portfolioId, query),
		enabled: portfolioId !== undefined,
		// Only another page or order of the same trades. Rows of another account or filter would be wrong.
		placeholderData: (previous, previousQuery) => {
			if (!previousQuery) return undefined;
			const [, scopeId, shown] = previousQuery.queryKey;
			return listKey(scopeId, shown) === listKey(portfolioId, query)
				? previous
				: undefined;
		},
	});
	// A retry without data is pending again. The error stays until the answer, so Retry keeps its place and focus.
	const isRetrying =
		(list.isPending || list.isPlaceholderData) && list.errorUpdateCount > 0;
	const isError = accounts.isError || list.isError || isRetrying;
	return {
		data: isRetrying ? undefined : list.data,
		/** The rows of the page before stay until the rows of this one are there. */
		isTurning: list.isPlaceholderData && !isRetrying,
		isOffline: list.isPaused,
		filter:
			portfolioId === undefined
				? undefined
				: { ...query, ...NO_PLACE, portfolioId },
		isError,
		isFetching: list.isFetching || accounts.isFetching,
		prefetchPage: (page: number) =>
			void queryClient.prefetchQuery(
				pageOptions(portfolioId, { ...query, page }),
			),
		isLoading: !isError && (accounts.isLoading || list.isPending),
		retry: () => (accounts.isError ? accounts.refetch() : list.refetch()),
	};
}
