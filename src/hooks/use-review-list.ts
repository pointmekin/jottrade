import { useQuery } from "@tanstack/react-query";
import { useAccounts } from "@/hooks/use-accounts";
import { authClient } from "@/lib/auth-client";
import { toDayKey } from "@/lib/date";
import { type ScopeSearch, toSelection } from "@/lib/journal-search";
import { selectedDays } from "@/lib/period-strip";
import { QueryKey } from "@/lib/query-keys";
import type { ReviewKind } from "@/lib/review";
import { getReviewList } from "@/server/reviewActions";

/** The days or weeks of the chosen period, for the list beside the review. */
export function useReviewList(
	search: Pick<ScopeSearch, "period" | "dateFrom" | "dateTo">,
	kind: ReviewKind,
	isEnabled: boolean,
) {
	const { activeAccount } = useAccounts();
	const { data: session } = authClient.useSession();
	const userId = session?.user.id;
	const portfolioId = activeAccount?.id;
	const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
	const { from, to } = selectedDays(
		toSelection(search),
		toDayKey(new Date(), timeZone),
		timeZone,
	);
	return useQuery({
		queryKey: [QueryKey.ReviewList, userId, portfolioId, kind, from, to],
		queryFn: () =>
			getReviewList({
				data: { portfolioId: portfolioId as number, kind, from, to },
			}),
		enabled: isEnabled && !!userId && portfolioId !== undefined,
	});
}

export type ReviewListQuery = ReturnType<typeof useReviewList>;
