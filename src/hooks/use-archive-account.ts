import {
	type MutateOptions,
	type QueryClient,
	useMutation,
	useQueryClient,
} from "@tanstack/react-query";
import { useRef } from "react";
import { toast } from "sonner";
import { useAccounts } from "@/hooks/use-accounts";
import { QueryKey } from "@/lib/query-keys";
import {
	archiveTradingAccount,
	restoreTradingAccount,
} from "@/server/accountArchiveActions";
import type { AccountRecord } from "@/server/portfolioActions";

type Target = Pick<AccountRecord, "id" | "name">;

/** A second press can come before React disables the button. It must not send a second request. */
const isRunning = (client: QueryClient, mutationKey: string[], id: number) =>
	client.isMutating({
		mutationKey,
		predicate: ({ state }) => (state.variables as Target).id === id,
	}) > 0;

const ARCHIVE = ["archive-account"];
const RESTORE = ["restore-account"];

export function useArchiveAccount() {
	const queryClient = useQueryClient();
	const { leaveAccount } = useAccounts();
	const mutation = useMutation({
		mutationKey: ARCHIVE,
		mutationFn: ({ id }: Target) => archiveTradingAccount({ data: { id } }),
		onSuccess: async (_, { id, name }) => {
			// The accounts first: the old list still has this account as the default one.
			await queryClient.invalidateQueries({ queryKey: [QueryKey.Accounts] });
			leaveAccount(id);
			void queryClient.invalidateQueries();
			toast.success(`Archived ${name}`);
		},
	});
	const archive = (
		account: Target,
		options?: MutateOptions<{ success: boolean }, Error, Target>,
	) => {
		if (!isRunning(queryClient, ARCHIVE, account.id))
			mutation.mutate(account, options);
	};
	return { ...mutation, archive };
}

/** It also refreshes the broker connections, so a connected account syncs again at once. */
export function useRestoreAccount() {
	const queryClient = useQueryClient();
	const pressedRef = useRef<Element | null>(null);
	const mutation = useMutation({
		mutationKey: RESTORE,
		mutationFn: ({ id }: Target) => restoreTradingAccount({ data: { id } }),
		onSuccess: async (_, { name }) => {
			await queryClient.invalidateQueries({ queryKey: [QueryKey.Accounts] });
			void queryClient.invalidateQueries();
			toast.success(`${name} is in use again`);
			// The pressed button goes away now. A browser can also leave the focus on the body after a click.
			const focused = document.activeElement;
			if (focused === pressedRef.current || focused === document.body)
				document.querySelector("h1")?.focus();
		},
		onError: (error) => toast.error(error.message),
	});
	const restore = (account: Target) => {
		if (isRunning(queryClient, RESTORE, account.id)) return;
		pressedRef.current = document.activeElement;
		mutation.mutate(account);
	};
	return { isPending: mutation.isPending, restore };
}
