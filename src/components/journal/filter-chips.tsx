import { X } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { useAppliedView } from "@/hooks/use-saved-views";
import { SymbolMatch } from "@/lib/analysis-scope";
import { hourLabel, WEEKDAY_NAMES } from "@/lib/date";
import { HABIT_GROUP_LABEL, sessionName } from "@/lib/insights";
import { toHabitGroups } from "@/lib/journal-search";
import { PLAN_ADHERENCE_LABEL } from "@/lib/playbook-check";
import { RULE_CHECK_GROUP_TEXT } from "@/lib/rule-check-text";
import type { FilterChipsProps, JournalFilters } from "./FilterBar";

function FilterChip({
	children,
	clearLabel,
	onClear,
}: {
	children: ReactNode;
	clearLabel: string;
	onClear: () => void;
}) {
	return (
		<Badge variant="secondary" className="bg-pressed text-foreground">
			{children}
			<button
				type="button"
				className="rounded-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
				aria-label={clearLabel}
				onClick={onClear}
			>
				<X className="h-3 w-3" />
			</button>
		</Badge>
	);
}

function SavedViewChip({
	filters,
	onClear,
}: {
	filters: JournalFilters;
	onClear: () => void;
}) {
	const { view, isModified } = useAppliedView(filters);
	if (!view) return null;
	return (
		<FilterChip clearLabel="Close saved view" onClear={onClear}>
			View: {view.name}
			{isModified && (
				<span className="text-muted-foreground motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200">
					, changed
				</span>
			)}
		</FilterChip>
	);
}

/** The active filters that the filter bar cannot show, most of them from a link. Each one can be cleared. */
export function FilterChips({ filters, onFiltersChange }: FilterChipsProps) {
	const update = (patch: Partial<JournalFilters>) =>
		onFiltersChange({ ...filters, ...patch });
	return (
		<div className="flex gap-2 overflow-x-auto [scrollbar-width:none] *:shrink-0 not-empty:py-1.5">
			<SavedViewChip
				filters={filters}
				onClear={() => update({ savedView: undefined })}
			/>
			{filters.symbol && filters.symbolMatch === SymbolMatch.Exact && (
				<FilterChip
					clearLabel="Clear symbol filter"
					onClear={() => update({ symbol: undefined, symbolMatch: undefined })}
				>
					Symbol is {filters.symbol}
				</FilterChip>
			)}
			{filters.adherence && (
				<FilterChip
					clearLabel="Clear plan filter"
					onClear={() => update({ adherence: undefined })}
				>
					Plan: {PLAN_ADHERENCE_LABEL[filters.adherence]}
				</FilterChip>
			)}
			{filters.ruleCheck && (
				<FilterChip
					clearLabel="Clear rule check filter"
					onClear={() => update({ ruleCheck: undefined })}
				>
					Rules: {RULE_CHECK_GROUP_TEXT[filters.ruleCheck]}
				</FilterChip>
			)}
			{filters.weekday !== undefined && (
				<FilterChip
					clearLabel="Clear day filter"
					onClear={() => update({ weekday: undefined })}
				>
					Day: {WEEKDAY_NAMES[filters.weekday]}
				</FilterChip>
			)}
			{filters.entryHour !== undefined && (
				<FilterChip
					clearLabel="Clear entry hour filter"
					onClear={() => update({ entryHour: undefined })}
				>
					Entry hour: {hourLabel(filters.entryHour)}
				</FilterChip>
			)}
			{filters.session && (
				<FilterChip
					clearLabel="Clear session filter"
					onClear={() => update({ session: undefined })}
				>
					Session: {sessionName(filters.session)}
				</FilterChip>
			)}
			{filters.habit && (
				<FilterChip
					clearLabel="Clear habit filter"
					onClear={() => update({ habit: undefined })}
				>
					{toHabitGroups(filters.habit)
						?.map((group) => HABIT_GROUP_LABEL[group])
						.join(", ")}
				</FilterChip>
			)}
		</div>
	);
}
