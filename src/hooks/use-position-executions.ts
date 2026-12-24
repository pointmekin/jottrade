import { useQuery } from "@tanstack/react-query";
import { QueryKey } from "@/lib/query-keys";
import { getPositionExecutions } from "@/server/positionActions";

/** The fills of one trade. A trade without fill rows returns its own entry and exit. */
export function usePositionExecutions(tradeId: number, enabled = true) {
	return useQuery({
		queryKey: [QueryKey.PositionExecutions, tradeId],
		queryFn: () => getPositionExecutions({ data: { tradeId } }),
		enabled,
	});
}
