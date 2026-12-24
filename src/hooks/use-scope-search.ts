import { useSearch } from "@tanstack/react-router";
import { SCOPE_SEARCH_KEYS, type ScopeSearch } from "@/lib/journal-search";

/** The scope in the address of the current page, for a link to the same trades. Other params stay behind. */
export function useScopeSearch(): Partial<ScopeSearch> {
	const search: Partial<ScopeSearch> = useSearch({ strict: false });
	return Object.fromEntries(
		SCOPE_SEARCH_KEYS.filter((key) => search[key] !== undefined).map((key) => [
			key,
			search[key],
		]),
	);
}
