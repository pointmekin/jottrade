import { ListFilter } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { useFilterControls } from "@/hooks/use-filter-controls";
import type { SymbolMatch } from "@/lib/analysis-scope";
import type { PeriodPreset } from "@/lib/period";
import type { PlanAdherence } from "@/lib/playbook-check";
import type { RuleOutcome } from "@/lib/risk-rule-evaluation";
import type { TradeSide, TradeStatus } from "@/lib/trade";
import type { TagMatch } from "@/lib/trade-tag";
import { FilterFields } from "./filter-fields";
import { SavedViewsMenu } from "./saved-views-menu";
import { SymbolSearch } from "./symbol-search";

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
	session?: string;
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

/** On Trades: search, Filter, Views and the buttons of the page. "Filter" hides the filters, which take a second row where the first has no room. */
export function FilterBar({
	filters,
	onFiltersChange,
	hasCounts = false,
	children,
}: FilterBarProps) {
	const [isExpanded, setIsExpanded] = useState(true);
	const fieldsId = useId();
	const { update, symbolInput, setSymbolInput, activeCount, clearAll } =
		useFilterControls({ filters, onFiltersChange });

	return (
		<section aria-label="Filters" className="@container">
			<div className="flex min-h-11 flex-wrap items-center gap-x-2 gap-y-2">
				<SymbolSearch
					value={symbolInput}
					onChange={setSymbolInput}
					className="flex-1 sm:max-w-56"
				/>
				<Button
					variant="outline"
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
						className="order-last -mx-4 flex w-[calc(100%+2rem)] gap-1.5 animate-in items-center overflow-x-auto px-4 py-px duration-200 ease-smooth [scrollbar-width:none] fade-in slide-in-from-top-1 *:shrink-0 md:mx-0 md:w-full md:flex-wrap md:px-0 @5xl:order-none @5xl:w-auto @5xl:min-w-0 @5xl:flex-1 @5xl:slide-in-from-top-0 @5xl:slide-in-from-left-2"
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
