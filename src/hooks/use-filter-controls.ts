import { useCallback, useEffect, useState } from "react";
import type {
	FilterChipsProps,
	JournalFilters,
} from "@/components/journal/FilterBar";
import { CLEARED_TRADE_FILTERS } from "@/lib/journal-search";

const SYMBOL_DEBOUNCE_MS = 300;

function useDebouncedSymbol(
	symbol: string | undefined,
	onCommit: (symbol: string | undefined) => void,
) {
	const [symbolInput, setSymbolInput] = useState(symbol ?? "");
	const [syncedSymbol, setSyncedSymbol] = useState(symbol);
	if (symbol !== syncedSymbol) {
		setSyncedSymbol(symbol);
		setSymbolInput(symbol ?? "");
	}
	useEffect(() => {
		const timer = setTimeout(() => {
			if (symbolInput !== (symbol ?? "")) onCommit(symbolInput || undefined);
		}, SYMBOL_DEBOUNCE_MS);
		return () => clearTimeout(timer);
	}, [symbol, symbolInput, onCommit]);
	return [symbolInput, setSymbolInput] as const;
}

/** The state that the row of filters on Trades and the "Filter" button of the other pages share. */
export function useFilterControls({
	filters,
	onFiltersChange,
}: FilterChipsProps) {
	const update = useCallback(
		(patch: Partial<JournalFilters>) =>
			onFiltersChange({ ...filters, ...patch }),
		[filters, onFiltersChange],
	);
	const commitSymbol = useCallback(
		(symbol: string | undefined) => update({ symbol, symbolMatch: undefined }),
		[update],
	);
	const [symbolInput, setSymbolInput] = useDebouncedSymbol(
		filters.symbol,
		commitSymbol,
	);
	const activeCount = [
		filters.symbol,
		filters.side,
		filters.status,
		filters.setupId,
		filters.adherence,
		filters.ruleCheck,
		filters.confidence,
		filters.mistake,
		filters.tags,
		filters.weekday !== undefined,
		filters.entryHour !== undefined,
		filters.session,
		filters.habit,
	].filter(Boolean).length;
	const clearAll = () => {
		setSymbolInput("");
		update(CLEARED_TRADE_FILTERS);
	};
	return { update, symbolInput, setSymbolInput, activeCount, clearAll };
}
