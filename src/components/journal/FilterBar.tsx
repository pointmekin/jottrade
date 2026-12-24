import { Filter, X } from "lucide-react";
import { useCallback, useEffect, useId, useState } from "react";
import { PeriodPicker } from "@/components/period-picker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { SymbolMatch } from "@/lib/analysis-scope";
import { CLEARED_TRADE_FILTERS } from "@/lib/journal-search";
import { PeriodPreset } from "@/lib/period";
import type { PlanAdherence } from "@/lib/playbook-check";
import type { RuleOutcome } from "@/lib/risk-rule-evaluation";
import type { TradeSide, TradeStatus } from "@/lib/trade";
import type { TagMatch } from "@/lib/trade-tag";
import { FilterFields } from "./filter-fields";
import { SavedViewsMenu } from "./saved-views-menu";

const SYMBOL_DEBOUNCE_MS = 300;

/** Read from and written to the URL search params. */
export type JournalFilters = {
	symbol?: string;
	symbolMatch?: SymbolMatch;
	side?: TradeSide;
	status?: TradeStatus;
	/** A strategy id, or "none". */
	setupId?: string;
	adherence?: PlanAdherence;
	ruleCheck?: RuleOutcome;
	/** Comma-separated confidence levels. */
	confidence?: string;
	mistake?: string;
	/** Comma-separated tag ids. */
	tags?: string;
	tagMatch?: TagMatch;
	weekday?: number;
	entryHour?: number;
	period?: PeriodPreset;
	dateFrom?: string;
	dateTo?: string;
	savedView?: number;
};

export interface FilterBarProps {
	filters: JournalFilters;
	onFiltersChange: (filters: JournalFilters) => void;
}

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

export function FilterBar({ filters, onFiltersChange }: FilterBarProps) {
	const [isExpanded, setIsExpanded] = useState(false);
	const fieldsId = useId();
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

	const period = filters.period ?? PeriodPreset.All;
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
	].filter(Boolean).length;
	const clearAll = () => {
		setSymbolInput("");
		update(CLEARED_TRADE_FILTERS);
	};

	return (
		<section aria-label="Filters" className="border-y border-border">
			<div className="flex min-w-0 flex-wrap items-center gap-2 py-2.5">
				<PeriodPicker
					value={{ preset: period, from: filters.dateFrom, to: filters.dateTo }}
					onChange={(next) =>
						update({
							period: next.preset,
							dateFrom: next.from,
							dateTo: next.to,
						})
					}
				/>
				<SavedViewsMenu filters={filters} update={update} />
				<Button
					variant="outline"
					aria-expanded={isExpanded}
					aria-controls={fieldsId}
					onClick={() => setIsExpanded(!isExpanded)}
				>
					<Filter className="size-3.5" />
					Filters
					{activeCount > 0 && (
						<Badge className="px-1.5 py-0">{activeCount}</Badge>
					)}
				</Button>
				{activeCount > 0 && (
					<Button variant="ghost" className="sm:ml-auto" onClick={clearAll}>
						<X className="size-3.5" /> Clear all
					</Button>
				)}
			</div>
			{isExpanded && (
				<FilterFields
					id={fieldsId}
					filters={filters}
					symbolInput={symbolInput}
					onSymbolInput={setSymbolInput}
					update={update}
				/>
			)}
		</section>
	);
}
