import { useAccounts } from "@/hooks/use-accounts";
import { useTodayOf } from "@/hooks/use-today";
import { hasPropLimits } from "@/lib/prop-limits";

/** The overall loss limit of an account and the result of its closed trades. An account without prop limits asks for nothing. */
export function useOverall(portfolioId: number | undefined) {
	const { accounts } = useAccounts();
	const account = accounts.find(({ id }) => id === portfolioId);
	const hasLimits = Boolean(account && hasPropLimits(account));
	const query = useTodayOf(hasLimits ? portfolioId : undefined);
	return {
		facts: query.data?.overall ?? null,
		/** There are limits, but no facts to check them with. */
		isUnread: hasLimits && query.data === undefined,
		isError: hasLimits && query.data === undefined && query.isError,
		retry: query.refetch,
	};
}
