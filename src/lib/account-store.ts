import { create } from "zustand";
import { persist } from "zustand/middleware";

type AccountStoreState = {
	activeByUser: Record<string, number>;
	/** The currency of "All accounts" while it is open. The last single account stays in `activeByUser`. */
	allByUser: Record<string, string>;
	/** Whether "All accounts" counts the demo accounts. */
	withDemoByUser: Record<string, boolean>;
	setActiveAccount: (userId: string, accountId: number) => void;
	clearActiveAccount: (userId: string) => void;
	showAllAccounts: (userId: string, currency: string) => void;
	setWithDemo: (userId: string, withDemo: boolean) => void;
};

const without = <T>(byUser: Record<string, T>, userId: string) => {
	const rest = { ...byUser };
	delete rest[userId];
	return rest;
};

export const useAccountStore = create<AccountStoreState>()(
	persist(
		(set) => ({
			activeByUser: {},
			allByUser: {},
			withDemoByUser: {},
			setActiveAccount: (userId, accountId) =>
				set((state) => ({
					activeByUser: { ...state.activeByUser, [userId]: accountId },
					allByUser: without(state.allByUser, userId),
				})),
			clearActiveAccount: (userId) =>
				set((state) => ({ activeByUser: without(state.activeByUser, userId) })),
			showAllAccounts: (userId, currency) =>
				set((state) => ({
					allByUser: { ...state.allByUser, [userId]: currency },
				})),
			setWithDemo: (userId, withDemo) =>
				set((state) => ({
					withDemoByUser: { ...state.withDemoByUser, [userId]: withDemo },
				})),
		}),
		{ name: "jottrade.active-accounts", version: 1 },
	),
);
