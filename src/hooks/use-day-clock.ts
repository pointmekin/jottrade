import { useMemo } from "react";
import { useAccounts } from "@/hooks/use-accounts";
import { groupClock } from "@/lib/account-group";
import { type DayClock, screenClock } from "@/lib/trading-day";

/**
 * The trading day of an account: the active one, or the one that a page shows.
 * With "All accounts" it is the clock of the account whose day started last.
 */
export function useDayClock(portfolioId?: number): DayClock {
	const { accounts, activeAccount, group } = useAccounts();
	const clockOfScreen = () => {
		if (portfolioId !== undefined)
			return screenClock(accounts.find(({ id }) => id === portfolioId));
		return group ? groupClock(group.accounts) : screenClock(activeAccount);
	};
	const { timeZone, dayEndsAt } = clockOfScreen();
	return useMemo(() => ({ timeZone, dayEndsAt }), [timeZone, dayEndsAt]);
}

/** The trading day of each trade in a list of several accounts. */
export function useClockOf() {
	const { accounts } = useAccounts();
	return useMemo(() => {
		const clocks = new Map(
			accounts.map((account) => [account.id, screenClock(account)]),
		);
		return ({ portfolioId }: { portfolioId?: number }) =>
			(portfolioId === undefined ? undefined : clocks.get(portfolioId)) ??
			screenClock(undefined);
	}, [accounts]);
}
