import { useQuery } from "@tanstack/react-query";
import { isCurrencyFixed } from "@/lib/account-currency";
import { QueryKey } from "@/lib/query-keys";
import { getCurrencyUse } from "@/server/portfolioActions";

/** What the account holds in its currency. With `currency`, also what stops a change to it. */
export const useCurrencyUse = (
	id: number | undefined,
	{ currency, enabled = true }: { currency?: string; enabled?: boolean } = {},
) =>
	useQuery({
		queryKey: [QueryKey.CurrencyUse, id, currency],
		queryFn: () => getCurrencyUse({ data: { id: id as number, currency } }),
		enabled: enabled && id !== undefined,
	});

/** A new account can have each currency. The currency of a saved account waits for the check. */
export function useCanChooseCurrency(id: number | undefined, enabled: boolean) {
	const { data } = useCurrencyUse(id, { enabled });
	return id === undefined || (data !== undefined && !isCurrencyFixed(data));
}
