import { useQuery } from "@tanstack/react-query";
import { QueryKey } from "@/lib/query-keys";
import { getPropEntries } from "@/server/propEntryActions";

/** The fees and payouts of every prop account. One read gives each list and the total. */
export const usePropEntries = () =>
	useQuery({
		queryKey: [QueryKey.PropEntries],
		queryFn: () => getPropEntries(),
	});
