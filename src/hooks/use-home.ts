import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccounts } from "@/hooks/use-accounts";
import { useAnalysisScope } from "@/hooks/use-analysis-scope";
import { BROKER_SYNC_STALE_MS } from "@/lib/broker-connection";
import type { ScopeSearch } from "@/lib/journal-search";
import { QueryKey } from "@/lib/query-keys";
import { getAnalytics } from "@/server/getAnalytics";
import { getHabitInsights } from "@/server/getInsights";
import {
	getHomeToday,
	getHomeTrades,
	getOpenPositions,
	getReviewFocus,
} from "@/server/homeActions";
import { answerReviewPromise } from "@/server/reviewActions";

const accountOf = (portfolioId: number | undefined) => ({
	portfolioId: portfolioId ?? 0,
});

/** Today, live. The period and the filters of the page are not in it. */
export function useHomeToday() {
	const portfolioId = useAccounts().activeAccount?.id;
	return useQuery({
		queryKey: [QueryKey.HomeToday, portfolioId],
		queryFn: () =>
			getHomeToday({
				data: {
					...accountOf(portfolioId),
					timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
				},
			}),
		enabled: portfolioId !== undefined,
		// A day that ends while the page is open must not keep the result of yesterday.
		refetchInterval: BROKER_SYNC_STALE_MS,
	});
}

export function useOpenPositions() {
	const portfolioId = useAccounts().activeAccount?.id;
	return useQuery({
		queryKey: [QueryKey.OpenPosition, portfolioId],
		queryFn: () => getOpenPositions({ data: accountOf(portfolioId) }),
		enabled: portfolioId !== undefined,
	});
}

/** The key starts as a review, so each change to a review also refreshes the focus. */
export function useReviewFocus() {
	const portfolioId = useAccounts().activeAccount?.id;
	return useQuery({
		queryKey: [QueryKey.ReviewPeriod, "focus", portfolioId],
		queryFn: () => getReviewFocus({ data: accountOf(portfolioId) }),
		enabled: portfolioId !== undefined,
	});
}

export function useAnswerFocus() {
	const portfolioId = useAccounts().activeAccount?.id;
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (answer: { promiseReviewId: number; kept: boolean | null }) =>
			answerReviewPromise({ data: { ...accountOf(portfolioId), ...answer } }),
		onSuccess: () =>
			Promise.all(
				[QueryKey.ReviewPeriod, QueryKey.ReviewList].map((key) =>
					queryClient.invalidateQueries({ queryKey: [key] }),
				),
			),
	});
}

/** The parts of Home that follow the period and the filters. */
export function useHomeScope(search: ScopeSearch) {
	const { scope, enabled } = useAnalysisScope(search);
	const summary = useQuery({
		queryKey: [QueryKey.Analytics, scope],
		queryFn: () => getAnalytics({ data: scope }),
		enabled,
	});
	const trades = useQuery({
		queryKey: [QueryKey.HomeTrades, scope],
		queryFn: () => getHomeTrades({ data: scope }),
		enabled,
	});
	const habits = useQuery({
		queryKey: [QueryKey.HabitInsights, scope],
		queryFn: () => getHabitInsights({ data: scope }),
		enabled,
	});
	return { summary, trades, habits };
}

export type HomeSummary = NonNullable<
	ReturnType<typeof useHomeScope>["summary"]["data"]
>;
