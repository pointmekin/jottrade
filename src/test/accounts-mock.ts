type MockAccount = { id: number; archivedAt?: string | null };
type MockState = {
	accounts: readonly MockAccount[];
	activeAccount?: MockAccount;
};

/** What `useAccounts` adds to its accounts. A test account without `archivedAt` is in use. */
export function withUse<State extends MockState>(state: State) {
	const accounts = state.accounts.map((account) => ({
		...account,
		archivedAt: account.archivedAt ?? null,
	}));
	return {
		...state,
		accounts,
		accountsInUse: accounts.filter(({ archivedAt }) => archivedAt === null),
		targetAccount: state.activeAccount?.archivedAt
			? undefined
			: state.activeAccount,
	};
}
