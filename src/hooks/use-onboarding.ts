import { useQuery } from "@tanstack/react-query";
import { useAccounts } from "@/hooks/use-accounts";
import { authClient } from "@/lib/auth-client";
import { deriveOnboarding } from "@/lib/onboarding";
import { QueryKey } from "@/lib/query-keys";
import { getOnboarding } from "@/server/onboardingActions";

export function useOnboarding() {
	const { data: session } = authClient.useSession();
	const userId = session?.user?.id;
	const { activeAccount } = useAccounts();
	const isSample = activeAccount?.isSample ?? false;
	const isArchived = Boolean(activeAccount?.archivedAt);

	const query = useQuery({
		queryKey: [QueryKey.Onboarding, userId],
		queryFn: () => getOnboarding(),
		enabled: !!userId,
	});

	const progress = query.data ? deriveOnboarding(query.data.facts) : undefined;
	const isDismissed = query.data?.isDismissed ?? false;

	return {
		/** The sample account has trades, so its pages are not empty. */
		hasTrades: isSample || query.data?.facts.hasTrades,
		progress,
		isDismissed,
		// Its steps would write to the sample account or to the archived one.
		isChecklistVisible:
			!isSample &&
			!isArchived &&
			!!progress &&
			!isDismissed &&
			!progress.isComplete,
		isLoading: query.isPending,
	};
}
