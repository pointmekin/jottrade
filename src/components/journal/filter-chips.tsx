import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { useAppliedView } from "@/hooks/use-saved-views";
import { useTags } from "@/hooks/use-tags";
import { SymbolMatch } from "@/lib/analysis-scope";
import { hourLabel, WEEKDAY_NAMES } from "@/lib/date";
import { NO_STRATEGY } from "@/lib/journal-search";
import { describePeriod, PeriodPreset } from "@/lib/period";
import { strategyLabel } from "@/lib/playbook";
import { PLAN_ADHERENCE_LABEL } from "@/lib/playbook-check";
import { QueryKey } from "@/lib/query-keys";
import { RULE_CHECK_GROUP_TEXT } from "@/lib/rule-check-text";
import { TradeStatus } from "@/lib/trade";
import { parseTagIds, TagMatch } from "@/lib/trade-tag";
import { getStrategies } from "@/server/strategyActions";
import type { FilterBarProps, JournalFilters } from "./FilterBar";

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

function TagFilterChip({
	filters,
	onClear,
}: {
	filters: JournalFilters;
	onClear: () => void;
}) {
	const { data: tags = [] } = useTags();
	const ids = new Set(parseTagIds(filters.tags));
	const names = tags.filter((tag) => ids.has(tag.id)).map((tag) => tag.name);
	const match = filters.tagMatch === TagMatch.All ? "all of" : "any of";
	return (
		<FilterChip clearLabel="Clear tag filter" onClear={onClear}>
			Tags, {match}: {names.join(", ") || `${ids.size} tags`}
		</FilterChip>
	);
}

function StrategyFilterChip({
	setupId,
	onClear,
}: {
	setupId: string;
	onClear: () => void;
}) {
	const { data: strategies = [] } = useQuery({
		queryKey: [QueryKey.Strategies],
		queryFn: () => getStrategies(),
	});
	const strategy = strategies.find(({ id }) => String(id) === setupId);
	const name =
		setupId === NO_STRATEGY ? "None" : strategy && strategyLabel(strategy);
	return (
		<FilterChip clearLabel="Clear strategy filter" onClear={onClear}>
			Strategy: {name ?? setupId}
		</FilterChip>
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
					· Modified
				</span>
			)}
		</FilterChip>
	);
}

/** The scope date is the exit time for closed trades and the entry time for the others. */
const periodPrefix = (status?: TradeStatus) =>
	status === TradeStatus.Closed ? "Closed in" : "Closed or opened in";

/** The active filters in the page bar. Each one can be cleared. */
export function FilterChips({ filters, onFiltersChange }: FilterBarProps) {
	const period = filters.period ?? PeriodPreset.All;
	const update = (patch: Partial<JournalFilters>) =>
		onFiltersChange({ ...filters, ...patch });
	return (
		<div className="flex gap-2 overflow-x-auto [scrollbar-width:none] *:shrink-0 not-empty:py-1.5">
			<SavedViewChip
				filters={filters}
				onClear={() => update({ savedView: undefined })}
			/>
			{period !== PeriodPreset.All && (
				<FilterChip
					clearLabel="Clear period filter"
					onClear={() =>
						update({
							period: PeriodPreset.All,
							dateFrom: undefined,
							dateTo: undefined,
						})
					}
				>
					{periodPrefix(filters.status)}:{" "}
					{describePeriod({
						preset: period,
						from: filters.dateFrom,
						to: filters.dateTo,
					})}
				</FilterChip>
			)}
			{filters.symbol && (
				<FilterChip
					clearLabel="Clear symbol filter"
					onClear={() => update({ symbol: undefined, symbolMatch: undefined })}
				>
					{filters.symbolMatch === SymbolMatch.Exact ? "Symbol is" : "Symbol:"}{" "}
					{filters.symbol}
				</FilterChip>
			)}
			{filters.side && (
				<FilterChip
					clearLabel="Clear side filter"
					onClear={() => update({ side: undefined })}
				>
					{filters.side}
				</FilterChip>
			)}
			{filters.status && (
				<FilterChip
					clearLabel="Clear status filter"
					onClear={() => update({ status: undefined })}
				>
					{filters.status}
				</FilterChip>
			)}
			{filters.setupId && (
				<StrategyFilterChip
					setupId={filters.setupId}
					onClear={() => update({ setupId: undefined })}
				/>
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
			{filters.confidence && (
				<FilterChip
					clearLabel="Clear confidence filter"
					onClear={() => update({ confidence: undefined })}
				>
					Confidence: {filters.confidence.replaceAll(",", ", ")}
				</FilterChip>
			)}
			{filters.mistake && (
				<FilterChip
					clearLabel="Clear mistake filter"
					onClear={() => update({ mistake: undefined })}
				>
					Mistake: {filters.mistake.replaceAll(",", ", ")}
				</FilterChip>
			)}
			{filters.tags && (
				<TagFilterChip
					filters={filters}
					onClear={() => update({ tags: undefined, tagMatch: undefined })}
				/>
			)}
		</div>
	);
}
