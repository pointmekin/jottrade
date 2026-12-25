import { createContext, type ReactNode, useContext } from "react";
import type { AccountRecord } from "@/server/portfolioActions";

const ShownAccount = createContext<AccountRecord | undefined>(undefined);

export const useShownAccount = () => useContext(ShownAccount);

/**
 * The parts inside work on this account, whatever the account menu says. A trade
 * that opens from "All accounts" needs it: its money, its day, its rules and
 * each edit belong to its own account.
 */
export const AccountProvider = ({
	account,
	children,
}: {
	account: AccountRecord | undefined;
	children: ReactNode;
}) => <ShownAccount.Provider value={account}>{children}</ShownAccount.Provider>;
