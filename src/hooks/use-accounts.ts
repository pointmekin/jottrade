import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useShownAccount } from "@/hooks/use-shown-account";
import { isInUse } from "@/lib/account";
import { chosenGroup } from "@/lib/account-group";
import { useAccountStore } from "@/lib/account-store";
import { authClient } from "@/lib/auth-client";
import { QueryKey } from "@/lib/query-keys";
import {
	type AccountRecord,
	ensureDefaultAccount,
	getAccounts,
} from "@/server/portfolioActions";

// Every screen reads the active account's currency. A user who signed up
// before sign-up provisioning, or who deleted the default account, gets one
// through an explicit, idempotent POST; the GET never writes.
async function loadAccounts(): Promise<AccountRecord[]> {
	const accounts = await getAccounts();
	return accounts.some((account) => account.isDefault)
		? accounts
		: ensureDefaultAccount();
}

const NO_ACCOUNTS: AccountRecord[] = [];

/**
 * One account is active, or a group of accounts ("All accounts"). With a group
 * there is no `activeAccount`, so a part that needs one account must ask for it.
 * `scopeId` is what the reads that add accounts take.
 *
 * `accounts` has the archived ones too, to find the account of a record. A part that
 * offers accounts uses `accountsInUse`. `targetAccount` is the active account when it
 * can take a new record: an archived one that is open to read cannot.
 */
export function useAccounts() {
	const { data: session } = authClient.useSession();
	const userId = session?.user?.id;

	const query = useQuery({
		queryKey: [QueryKey.Accounts, userId],
		queryFn: loadAccounts,
		enabled: !!userId,
		staleTime: 60_000,
	});

	const activeId = useAccountStore((state) =>
		userId ? state.activeByUser[userId] : undefined,
	);

	const allCurrency = useAccountStore((state) =>
		userId ? state.allByUser[userId] : undefined,
	);
	const withDemo = useAccountStore((state) =>
		Boolean(userId && state.withDemoByUser[userId]),
	);

	const accounts = query.data ?? NO_ACCOUNTS;
	const accountsInUse = useMemo(() => accounts.filter(isInUse), [accounts]);
	const shownAccount = useShownAccount();
	const chosen = useMemo(
		() => chosenGroup(accounts, allCurrency, withDemo),
		[accounts, allCurrency, withDemo],
	);
	const group = shownAccount ? undefined : chosen;
	const ownAccount =
		accounts.find((account) => account.id === activeId) ??
		accounts.find((account) => account.isDefault) ??
		accounts[0];
	const activeAccount = shownAccount ?? (group ? undefined : ownAccount);

	const setActiveAccount = (accountId: number) => {
		if (userId) useAccountStore.getState().setActiveAccount(userId, accountId);
	};

	const showAllAccounts = (currency: string) => {
		if (userId) useAccountStore.getState().showAllAccounts(userId, currency);
	};

	const setWithDemo = (next: boolean) => {
		if (userId) useAccountStore.getState().setWithDemo(userId, next);
	};

	const clearActiveAccount = () => {
		if (userId) useAccountStore.getState().clearActiveAccount(userId);
	};

	/** Also while "All accounts" is open, because the account waits behind it. */
	const leaveAccount = (accountId: number) => {
		if (userId && useAccountStore.getState().activeByUser[userId] === accountId)
			clearActiveAccount();
	};

	// A refetch without data resets the query to pending. The error stays until the accounts load, so Retry keeps its place and focus.
	const isRetrying = query.isPending && query.errorUpdateCount > 0;

	return {
		accounts,
		accountsInUse,
		activeAccount,
		targetAccount:
			activeAccount && isInUse(activeAccount) ? activeAccount : undefined,
		group,
		scopeId: group?.scope ?? activeAccount?.id,
		withDemo,
		setActiveAccount,
		showAllAccounts,
		setWithDemo,
		clearActiveAccount,
		leaveAccount,
		isLoading: query.isPending && !isRetrying,
		isError: query.isError || isRetrying,
		isFetching: query.isFetching,
		refetch: query.refetch,
	};
}
