import { useQuery } from "@tanstack/react-query";
import { useAccounts } from "@/hooks/use-accounts";
import { authClient } from "@/lib/auth-client";
import { QueryKey } from "@/lib/query-keys";
import { getReviewQueue } from "@/server/reviewQueueActions";

export function useReviewQueue(openTrades = false, page = 1) {
	const { activeAccount } = useAccounts();
	const { data: session } = authClient.useSession();
	const userId = session?.user.id;
	const portfolioId = activeAccount?.id;
	return useQuery({
		queryKey: [QueryKey.ReviewQueue, userId, portfolioId, openTrades, page],
		queryFn: () =>
			getReviewQueue({
				data: { portfolioId: portfolioId as number, openTrades, page },
			}),
		enabled: !!userId && portfolioId !== undefined,
	});
}
