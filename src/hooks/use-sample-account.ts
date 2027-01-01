import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { useAccounts } from "@/hooks/use-accounts";
import { authClient } from "@/lib/auth-client";
import { CLEARED_TRADE_FILTERS } from "@/lib/journal-search";
import { QueryKey } from "@/lib/query-keys";
import { clearAccountReviewDrafts } from "@/lib/review-draft";
import { clearAccountTradeDraft } from "@/lib/trade-draft";
import {
	openSampleAccount,
	removeSampleAccount,
} from "@/server/sampleAccountActions";

/** A strategy or a tag that filters the page can belong to the other account. */
function useGoHome() {
	const navigate = useNavigate();
	return () => navigate({ to: "/home", search: CLEARED_TRADE_FILTERS });
}

export function useOpenSample() {
	const queryClient = useQueryClient();
	const { setActiveAccount } = useAccounts();
	const goHome = useGoHome();
	return useMutation({
		mutationFn: () =>
			openSampleAccount({
				data: {
					timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
				},
			}),
		onSuccess: async ({ accountId }) => {
			await queryClient.invalidateQueries({ queryKey: [QueryKey.Accounts] });
			setActiveAccount(accountId);
			// It also brings strategies, tags, rules and a review.
			void queryClient.invalidateQueries();
			await goHome();
		},
	});
}

export function useRemoveSample() {
	const queryClient = useQueryClient();
	const { data: session } = authClient.useSession();
	const { accounts, activeAccount, clearActiveAccount } = useAccounts();
	const sample = accounts.find(({ isSample }) => isSample);
	const goHome = useGoHome();
	return useMutation({
		mutationFn: () => removeSampleAccount(),
		onSuccess: async () => {
			if (sample && session?.user.id) {
				clearAccountReviewDrafts(session.user.id, sample.id);
				clearAccountTradeDraft(session.user.id, sample.id);
			}
			toast.success("Removed the sample trades");
			if (activeAccount?.isSample) {
				clearActiveAccount();
				await goHome();
			}
			void queryClient.invalidateQueries();
		},
	});
}
