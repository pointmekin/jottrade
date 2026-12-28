import {
	type QueryClient,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import type { SavedSymbol, SaveSymbolInput } from "@/lib/contract";
import { QueryKey } from "@/lib/query-keys";
import {
	deleteSavedSymbol,
	getSavedSymbols,
	saveSymbol,
} from "@/server/savedSymbolActions";

const SYMBOLS_KEY = [QueryKey.SavedSymbols];

/** Shows the answer at once. A read that started before the write would bring the old list back. */
async function setSymbols(
	client: QueryClient,
	change: (symbols: SavedSymbol[]) => SavedSymbol[],
) {
	await client.cancelQueries({ queryKey: SYMBOLS_KEY });
	client.setQueryData<SavedSymbol[]>(
		SYMBOLS_KEY,
		(symbols) => symbols && change(symbols),
	);
	void client.invalidateQueries({ queryKey: SYMBOLS_KEY });
}

export function useSavedSymbols() {
	return useQuery({ queryKey: SYMBOLS_KEY, queryFn: () => getSavedSymbols() });
}

export function useSaveSymbol() {
	const client = useQueryClient();
	return useMutation({
		mutationFn: (input: SaveSymbolInput) => saveSymbol({ data: input }),
		onSuccess: (saved) =>
			setSymbols(client, (symbols) =>
				[...symbols.filter(({ id }) => id !== saved.id), saved].sort((a, b) =>
					a.symbol.localeCompare(b.symbol),
				),
			),
	});
}

export function useDeleteSavedSymbol() {
	const client = useQueryClient();
	return useMutation({
		mutationFn: (id: number) => deleteSavedSymbol({ data: { id } }),
		onSuccess: (_result, removed) =>
			setSymbols(client, (symbols) =>
				symbols.filter(({ id }) => id !== removed),
			),
	});
}
