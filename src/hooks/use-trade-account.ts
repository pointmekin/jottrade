import { useMemo } from "react";
import { useAccounts } from "@/hooks/use-accounts";

/** The name of the account of a trade, for a list of several accounts. Undefined with one account, where each row would repeat it. */
export function useTradeAccount() {
	const { accounts, group } = useAccounts();
	const isGroup = group !== undefined;
	return useMemo(() => {
		if (!isGroup) return undefined;
		const names = new Map(accounts.map(({ id, name }) => [id, name]));
		return ({ portfolioId }: { portfolioId?: number }) =>
			portfolioId === undefined ? undefined : names.get(portfolioId);
	}, [accounts, isGroup]);
}
