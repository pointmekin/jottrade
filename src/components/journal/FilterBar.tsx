import { ListFilter, Search } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { SymbolMatch } from "@/lib/analysis-scope";
import type { TradingSession } from "@/lib/insights";
import { CLEARED_TRADE_FILTERS } from "@/lib/journal-search";
import type { PeriodPreset } from "@/lib/period";
import type { PlanAdherence } from "@/lib/playbook-check";
import type { RuleOutcome } from "@/lib/risk-rule-evaluation";
import type { TradeSide, TradeStatus } from "@/lib/trade";
import type { TagMatch } from "@/lib/trade-tag";
import { FilterFields } from "./filter-fields";
import { SavedViewsMenu } from "./saved-views-menu";

const SYMBOL_DEBOUNCE_MS = 300;

/** Read from and written to the URL search params. */
export type JournalFilters = {
	/** The trade next to the list. A saved view closes it, because the view can change the account. */
	trade?: number;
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
	session?: TradingSession;
	habit?: string;
	period?: PeriodPreset;
	dateFrom?: string;
	dateTo?: string;
	savedView?: number;
};

export interface FilterChipsProps {
	filters: JournalFilters;
	onFiltersChange: (filters: JournalFilters) => void;
}

interface FilterBarProps extends FilterChipsProps {
	/** Each option shows how many trades of the Trades list it would leave. */
	hasCounts?: boolean;
	/** More buttons at the end of the row. */
	children?: ReactNode;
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

/** Search, Filter, Views and the buttons of the page. "Filter" hides the filters, which take a second row where the first has no room. */
export function FilterBar({
	filters,
	onFiltersChange,
	hasCounts = false,
	children,
}: FilterBarProps) {
	const [isExpanded, setIsExpanded] = useState(true);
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

	return (
		<section aria-label="Filters" className="@container">
			<div className="flex min-h-11 flex-wrap items-center gap-x-1">
				<div className="relative flex min-w-0 flex-1 items-center sm:max-w-40">
					<Search
						aria-hidden
						className="pointer-events-none absolute left-0 size-4 text-faint"
						strokeWidth={1.5}
					/>
					<Input
						aria-label="Symbol"
						placeholder="Symbol"
						value={symbolInput}
						onChange={(event) => setSymbolInput(event.target.value)}
						className="border-transparent bg-transparent pl-6"
					/>
				</div>
				<Button
					variant="ghost"
					aria-expanded={isExpanded}
					aria-controls={isExpanded ? fieldsId : undefined}
					className="ml-auto @5xl:ml-0"
					onClick={() => setIsExpanded(!isExpanded)}
				>
					<ListFilter strokeWidth={1.5} />
					Filter
					{activeCount > 0 && (
						<span className="text-foreground">{activeCount}</span>
					)}
				</Button>
				{isExpanded && (
					<FilterFields
						id={fieldsId}
						filters={filters}
						hasCounts={hasCounts}
						update={update}
						onClear={activeCount > 0 ? clearAll : undefined}
					/>
				)}
				<div className="flex items-center gap-1 @5xl:ml-auto">
					<SavedViewsMenu filters={filters} update={update} />
					{children}
				</div>
			</div>
		</section>
	);
}
