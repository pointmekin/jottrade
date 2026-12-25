import { useQuery } from "@tanstack/react-query";
import { useAccounts } from "@/hooks/use-accounts";
import { isTradeAttributeFiltered } from "@/lib/analysis-scope";
import type { DailyResults } from "@/lib/calendar-days";
import { type ScopeSearch, toTradeQuery } from "@/lib/journal-search";
import { type StripRequest, toInstants } from "@/lib/period-strip";
import { QueryKey } from "@/lib/query-keys";
import type { DayClock } from "@/lib/trading-day";
import { getDailyResults } from "@/server/calendarActions";

const NO_RESULTS: DailyResults = {};

/** One read for all days on the strip. The filters change it; the chosen days do not. */
export function useDailyResults(
	search: ScopeSearch,
	request: StripRequest,
	clock: DayClock,
) {
	const { activeAccount } = useAccounts();
	const portfolioId = activeAccount?.id;
	// The page and the order belong to the list. In the key they would read the same days again.
	const filter = toTradeQuery(
		{ ...search, page: undefined, sort: undefined, dir: undefined },
		{ from: null, to: null },
		clock,
	);
	const input = { ...filter, ...toInstants(request, clock), ...clock };
	const query = useQuery({
		queryKey: [QueryKey.DailyResults, portfolioId, input],
		queryFn: () =>
			getDailyResults({
				data: { ...input, portfolioId: portfolioId as number },
			}),
		enabled: portfolioId !== undefined,
	});
	return {
		results: query.data?.days ?? NO_RESULTS,
		hasTrades: query.data?.hasTrades,
		isFiltered: isTradeAttributeFiltered({ ...filter, portfolioId: 0 }),
		isLoading: query.isPending,
		isError: query.isError,
		retry: () => query.refetch(),
	};
}

export type DailyResultsQuery = ReturnType<typeof useDailyResults>;
