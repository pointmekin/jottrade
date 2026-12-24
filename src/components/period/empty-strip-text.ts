import type { DailyResultsQuery } from "@/hooks/use-daily-results";

/** Why the strip has no bars. */
export function emptyStripText(query: DailyResultsQuery) {
	if (query.isLoading || query.isError) return undefined;
	if (!query.hasTrades) return "No trades on this account yet";
	if (Object.keys(query.results).length > 0) return undefined;
	return query.isFiltered
		? "No trades match the filters in these days"
		: "No trades in these days";
}
