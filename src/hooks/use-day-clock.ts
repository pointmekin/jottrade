import { useMemo } from "react";
import { useAccounts } from "@/hooks/use-accounts";
import { type DayClock, screenClock } from "@/lib/trading-day";

/** The trading day of an account: the active one, or the one that a page shows. */
export function useDayClock(portfolioId?: number): DayClock {
	const { accounts, activeAccount } = useAccounts();
	const { timeZone, dayEndsAt } = screenClock(
		portfolioId === undefined
			? activeAccount
			: accounts.find(({ id }) => id === portfolioId),
	);
	return useMemo(() => ({ timeZone, dayEndsAt }), [timeZone, dayEndsAt]);
}
