import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useAccounts } from "@/hooks/use-accounts";
import type { AccountScope } from "@/lib/account-scope";
import { FIND_TEXT_LIMIT, type FoundTrades } from "@/lib/find-trades";
import { QueryKey } from "@/lib/query-keys";
import { findTrades } from "@/server/findActions";

const TYPING_PAUSE_MS = 150;

export const FindStatus = {
	/** Nothing to search for, or no account to search. */
	Idle: "idle",
	Searching: "searching",
	Failed: "failed",
	Ready: "ready",
} as const;
export type FindStatus = (typeof FindStatus)[keyof typeof FindStatus];

const findQuery = (portfolioId: AccountScope, text: string) =>
	queryOptions({
		queryKey: [QueryKey.FindTrades, portfolioId, text],
		queryFn: ({ signal }) =>
			findTrades({ data: { portfolioId, text }, signal }),
	});

/** The trades of the active account for the text. While a search runs, `found` holds the rows of the text before it. */
export function useFindTrades(input: string) {
	const text = input.trim();
	const { activeAccount, group, scopeId, isLoading } = useAccounts();
	const queryClient = useQueryClient();
	const [settledText, setSettledText] = useState(text);
	useEffect(() => {
		const timer = setTimeout(() => setSettledText(text), TYPING_PAUSE_MS);
		return () => clearTimeout(timer);
	}, [text]);

	const onAccountLoaded =
		useRef<(scope: AccountScope | undefined) => void>(undefined);
	useEffect(() => {
		if (isLoading) return;
		onAccountLoaded.current?.(scopeId);
		onAccountLoaded.current = undefined;
	}, [scopeId, isLoading]);
	const isSearch = text.length > 0 && text.length <= FIND_TEXT_LIMIT;
	const query = useQuery({
		...findQuery(scopeId ?? 0, settledText),
		enabled:
			isSearch &&
			scopeId !== undefined &&
			settledText.length > 0 &&
			settledText.length <= FIND_TEXT_LIMIT,
		placeholderData: (previous: FoundTrades | undefined, previousQuery) =>
			JSON.stringify(previousQuery?.queryKey[1]) === JSON.stringify(scopeId)
				? previous
				: undefined,
	});

	function findStatus(): FindStatus {
		if (!isSearch || (scopeId === undefined && !isLoading))
			return FindStatus.Idle;
		if (settledText !== text) return FindStatus.Searching;
		if (query.isError && !query.isFetching) return FindStatus.Failed;
		if (query.data && !query.isPlaceholderData) return FindStatus.Ready;
		return FindStatus.Searching;
	}
	const status = findStatus();

	return {
		status,
		found: status === FindStatus.Idle ? undefined : query.data,
		accountName: activeAccount?.name ?? group?.label,
		retry: () => void query.refetch(),
		/** The results for the text as it is now, without the pause for typing. Waits for the accounts when they still load. */
		load: async () => {
			const scope = isLoading
				? await new Promise<AccountScope | undefined>((resolve) => {
						onAccountLoaded.current = resolve;
					})
				: scopeId;
			return scope === undefined
				? undefined
				: queryClient.fetchQuery(findQuery(scope, text));
		},
	};
}
