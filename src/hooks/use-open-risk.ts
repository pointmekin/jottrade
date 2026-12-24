import { useQuery } from "@tanstack/react-query";
import { QueryKey } from "@/lib/query-keys";
import { getOpenRisk } from "@/server/tradeRiskActions";

export function useOpenRisk(portfolioId: number | undefined) {
	return useQuery({
		queryKey: [QueryKey.OpenRisk, portfolioId],
		queryFn: () => getOpenRisk({ data: { portfolioId: portfolioId ?? 0 } }),
		enabled: Boolean(portfolioId),
	});
}
