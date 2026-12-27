import { queryOptions, useQuery } from "@tanstack/react-query";
import { QueryKey } from "@/lib/query-keys";
import { getServerSetup } from "@/server/setupActions";

export const serverSetupQuery = queryOptions({
	queryKey: [QueryKey.ServerSetup],
	queryFn: () => getServerSetup(),
	staleTime: Number.POSITIVE_INFINITY,
	gcTime: Number.POSITIVE_INFINITY,
});

/**
 * What this server can do. Undefined until the answer is here.
 * A prerendered page must use this hook and no loader: a loader runs in the build.
 */
export const useServerSetup = () => useQuery(serverSetupQuery).data;
