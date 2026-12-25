import { useQuery } from "@tanstack/react-query";
import { useAccounts } from "@/hooks/use-accounts";
import type { AccountGroup } from "@/lib/account-group";
import { BROKER_SYNC_STALE_MS } from "@/lib/broker-connection";
import { QueryKey } from "@/lib/query-keys";
import { deviceClock } from "@/lib/trading-day";
import { getHomeToday, getHomeTodays } from "@/server/homeActions";

/** Today of the active account, live. The period and the filters of the page are not in it. */
export const useHomeToday = () => useTodayOf(useAccounts().activeAccount?.id);

/** Today of each counted account of "All accounts". */
export function useGroupTodays({ scope }: Pick<AccountGroup, "scope">) {
	return useQuery({
		queryKey: [QueryKey.HomeToday, scope],
		queryFn: () =>
			getHomeTodays({
				data: { portfolioId: scope, timeZone: deviceClock().timeZone },
			}),
		refetchInterval: BROKER_SYNC_STALE_MS,
	});
}

export function useTodayOf(portfolioId: number | undefined) {
	return useQuery({
		queryKey: [QueryKey.HomeToday, portfolioId],
		queryFn: () =>
			getHomeToday({
				data: {
					portfolioId: portfolioId ?? 0,
					timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
				},
			}),
		enabled: portfolioId !== undefined,
		// A day that ends while the page is open must not keep the result of yesterday.
		refetchInterval: BROKER_SYNC_STALE_MS,
	});
}
