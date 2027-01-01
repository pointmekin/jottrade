import { breakevenNote } from "@/lib/trade-outcome";
import { useAccounts } from "./use-accounts";
import { useMoney } from "./use-money";

/** What the breakeven setting of the accounts in view does. Null while it is off. */
export function useBreakevenNote() {
	const { activeAccount, group } = useAccounts();
	const { formatMoney } = useMoney();
	const accounts = group?.accounts ?? (activeAccount ? [activeAccount] : []);
	return breakevenNote(accounts, formatMoney);
}
