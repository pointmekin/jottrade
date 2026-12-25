import { useQuery } from "@tanstack/react-query";
import { useAccounts } from "@/hooks/use-accounts";
import { type AccountScope, isAccountGroup } from "@/lib/account-scope";
import { isTradeAttributeFiltered } from "@/lib/analysis-scope";
import type { DailyResults } from "@/lib/calendar-days";
import { type ScopeSearch, toFilterQuery } from "@/lib/journal-search";
import {
	halfOpenDays,
	type StripRequest,
	toInstants,
} from "@/lib/period-strip";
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
	const { scopeId: portfolioId } = useAccounts();
	// The page and the order belong to the list. In the key they would read the same days again.
	const filter = toFilterQuery(
		{ ...search, page: undefined, sort: undefined, dir: undefined },
		clock,
		portfolioId,
	);
	const range = isAccountGroup(portfolioId)
		? halfOpenDays(request)
		: toInstants(request, clock);
	const input = { ...filter, ...range };
	const query = useQuery({
		queryKey: [QueryKey.DailyResults, portfolioId, input],
		queryFn: () =>
			getDailyResults({
				data: { ...input, portfolioId: portfolioId as AccountScope },
			}),
		enabled: portfolioId !== undefined,
	});
	return {
		results: query.data?.days ?? NO_RESULTS,
		hasTrades: query.data?.hasTrades,
		isFiltered: isTradeAttributeFiltered(filter),
		isLoading: query.isPending,
		isError: query.isError,
		retry: () => query.refetch(),
	};
}

export type DailyResultsQuery = ReturnType<typeof useDailyResults>;
