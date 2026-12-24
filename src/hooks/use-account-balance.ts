import { useQuery } from "@tanstack/react-query";
import { QueryKey } from "@/lib/query-keys";
import { getAnalytics } from "@/server/getAnalytics";

/** The recorded balance now, from all history. It is a suggestion: the trader reviews it before it counts as the balance of a trade. */
export function useAccountBalance(portfolioId: number | undefined) {
	const range = {
		portfolioId: portfolioId ?? 0,
		timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
	};
	const { data } = useQuery({
		queryKey: [QueryKey.Analytics, range],
		queryFn: () => getAnalytics({ data: range }),
		enabled: Boolean(portfolioId),
	});
	return data?.stats.totalBalance;
}
