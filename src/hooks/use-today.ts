import { skipToken, useQuery } from "@tanstack/react-query";
import { useAccounts } from "@/hooks/use-accounts";
import type { AccountGroup } from "@/lib/account-group";
import { BROKER_SYNC_STALE_MS } from "@/lib/broker-connection";
import { QueryKey } from "@/lib/query-keys";
import { isTodayFirst } from "@/lib/today-text";
import { deviceClock } from "@/lib/trading-day";
import { getHomeToday, getHomeTodays } from "@/server/homeActions";

/** Today of the active account, live. The period and the filters of the page are not in it. */
export const useHomeToday = () => useTodayOf(useAccounts().activeAccount?.id);

/** Today of each counted account of "All accounts". */
export function useGroupTodays(group: Pick<AccountGroup, "scope"> | undefined) {
	const scope = group?.scope;
	return useQuery({
		queryKey: [QueryKey.HomeToday, scope],
		queryFn: scope
			? () =>
					getHomeTodays({
						data: { portfolioId: scope, timeZone: deviceClock().timeZone },
					})
			: skipToken,
		refetchInterval: BROKER_SYNC_STALE_MS,
	});
}

/** Which part comes first on Home. Null until the answer is there, so the parts do not change places in view. */
export function useIsTodayFirst(group: AccountGroup | undefined) {
	const one = useHomeToday();
	const all = useGroupTodays(group);
	const query = group ? all : one;
	// After a failed try the page does not wait, and "Try again" on one part does not take the others away.
	const hasFailed = query.failureCount > 0 || query.errorUpdateCount > 0;
	if (!query.data) return hasFailed ? false : null;
	const todays = group
		? (all.data ?? []).map(({ today }) => today)
		: [one.data];
	return todays.some((today) => today && isTodayFirst(today, Date.now()));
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
