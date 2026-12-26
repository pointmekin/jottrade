import { useQuery } from "@tanstack/react-query";
import { useAccounts } from "@/hooks/use-accounts";
import type { AccountScope } from "@/lib/account-scope";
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

/** How many closed trades wait for a review, in the account or in all counted accounts. */
export function useReviewQueueCount() {
	const { scopeId } = useAccounts();
	const { data: session } = authClient.useSession();
	const userId = session?.user.id;
	return useQuery({
		queryKey: [QueryKey.ReviewQueue, userId, scopeId, "count"],
		queryFn: () =>
			getReviewQueueCount({ data: { portfolioId: scopeId as AccountScope } }),
		enabled: !!userId && scopeId !== undefined,
	});
}
