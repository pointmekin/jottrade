import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { useAccounts } from "@/hooks/use-accounts";
import { authClient } from "@/lib/auth-client";
import { QueryKey } from "@/lib/query-keys";
import { getReviewPreferences } from "@/server/reviewPreferenceActions";
import { PreferenceForm } from "./preference-form";

export function useReviewPreferences() {
	const { activeAccount } = useAccounts();
	const { data: session } = authClient.useSession();
	const portfolioId = activeAccount?.id;
	const userId = session?.user.id;
	return useQuery({
		queryKey: [QueryKey.ReviewPreferences, userId, portfolioId],
		queryFn: () =>
			getReviewPreferences({ data: { portfolioId: portfolioId as number } }),
		enabled: !!userId && portfolioId !== undefined,
	});
}
export function ReviewPreferences() {
	const { activeAccount } = useAccounts();
	const preferences = useReviewPreferences();
	if (!activeAccount) return null;
	if (preferences.isError)
		return (
			<p role="alert">
				Review preferences could not be loaded.{" "}
				<Button
					variant="outline"
					size="sm"
					onClick={() => preferences.refetch()}
				>
					Retry
				</Button>
			</p>
		);
	if (!preferences.data) return <p>Loading review preferences...</p>;
	return (
		<PreferenceForm
			key={`${activeAccount.id}:${preferences.data.timezone}:${preferences.data.weekStartsOn}:${preferences.data.dayEndsAt}`}
			portfolioId={activeAccount.id}
			{...preferences.data}
		/>
	);
}
