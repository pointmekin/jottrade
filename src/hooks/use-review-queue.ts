import { useQuery } from "@tanstack/react-query";
import { useAccounts } from "@/hooks/use-accounts";
import { authClient } from "@/lib/auth-client";
import { QueryKey } from "@/lib/query-keys";
import {
	getReviewQueue,
	getReviewQueueCount,
} from "@/server/reviewQueueActions";

function useQueueAccount() {
	const { activeAccount } = useAccounts();
	const { data: session } = authClient.useSession();
	const userId = session?.user.id;
	const portfolioId = activeAccount?.id;
	return {
		userId,
		portfolioId,
		enabled: !!userId && portfolioId !== undefined,
	};
}

export function useReviewQueue(openTrades = false, page = 1) {
	const { userId, portfolioId, enabled } = useQueueAccount();
	return useQuery({
		queryKey: [QueryKey.ReviewQueue, userId, portfolioId, openTrades, page],
		queryFn: () =>
			getReviewQueue({
				data: { portfolioId: portfolioId as number, openTrades, page },
			}),
		enabled,
	});
}

/** How many closed trades wait for a review, without the list. */
export function useReviewQueueCount() {
	const { userId, portfolioId, enabled } = useQueueAccount();
	return useQuery({
		queryKey: [QueryKey.ReviewQueue, userId, portfolioId, "count"],
		queryFn: () =>
			getReviewQueueCount({ data: { portfolioId: portfolioId as number } }),
		enabled,
	});
}
