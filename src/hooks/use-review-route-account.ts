import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useAccounts } from "@/hooks/use-accounts";

type Shown = { account?: number; active?: number; pending?: number };

/** "All accounts" from the menu, after one account. The old account must not come back with a reload. */
const leavesAccount = (old: Shown, account: number | undefined) =>
	old.active !== undefined && account !== undefined;

/** After a change of the active account, or when the address names an account that is not there. */
const needsAddress = (
	old: Shown,
	account: number | undefined,
	requestedId: number | undefined,
	activeId: number,
) =>
	account !== activeId &&
	(old.active !== activeId ||
		(account !== undefined && requestedId === undefined));

export function useReviewRouteAccount(account: number | undefined) {
	const navigate = useNavigate({ from: "/reviews" });
	const { activeAccount, accounts, group, setActiveAccount } = useAccounts();
	const isGroup = group !== undefined;
	const previous = useRef<Shown>({});
	const requestedId = accounts.find((item) => item.id === account)?.id;
	useEffect(() => {
		const old = previous.current;
		const setAddress = (next: number | undefined) =>
			void navigate({
				search: (previous) => ({ ...previous, account: next }),
			});
		if (account !== old.account || old.active === undefined) {
			old.account = account;
			old.pending = requestedId;
		}
		if (old.pending !== undefined && old.pending !== activeAccount?.id) {
			setActiveAccount(old.pending);
			return;
		}
		old.pending = undefined;
		if (!activeAccount) {
			if (isGroup && leavesAccount(old, account)) setAddress(undefined);
			return;
		}
		const isOld = needsAddress(old, account, requestedId, activeAccount.id);
		old.active = activeAccount.id;
		if (isOld) setAddress(activeAccount.id);
	}, [
		account,
		activeAccount,
		isGroup,
		requestedId,
		setActiveAccount,
		navigate,
	]);
	return !account || account === activeAccount?.id;
}
