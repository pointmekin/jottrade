import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { useAppliedView } from "@/hooks/use-saved-views";
import { useTags } from "@/hooks/use-tags";
import { useTradingSessions } from "@/hooks/use-trading-sessions";
import { SymbolMatch } from "@/lib/analysis-scope";
import { hourLabel, WEEKDAY_NAMES } from "@/lib/date";
import { HABIT_GROUP_LABEL } from "@/lib/insights";
import { NO_STRATEGY, toHabitGroups } from "@/lib/journal-search";
import { strategyLabel } from "@/lib/playbook";
import { PLAN_ADHERENCE_LABEL } from "@/lib/playbook-check";
import { QueryKey } from "@/lib/query-keys";
import { RULE_CHECK_GROUP_TEXT } from "@/lib/rule-check-text";
import {
	confidenceLabel,
	mistakeLabel,
	TRADE_SIDE_LABEL,
	TRADE_STATUS_LABEL,
} from "@/lib/trade";
import { parseTagIds, TagMatch } from "@/lib/trade-tag";
import { sessionName } from "@/lib/trading-session";
import { getStrategies } from "@/server/strategyActions";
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

/** An old link or view can name a session that the trader removed. It has no trades, so the chip says why. */
function SessionFilterText({ session }: { session: string }) {
	const { data } = useTradingSessions();
	if (!data) return "Session";
	const name = sessionName(data.sessions, session);
	return name ? `Session: ${name}` : "Session: no longer in your list";
}

function StrategyFilterText({ setupId }: { setupId: string }) {
	const { data } = useQuery({
		queryKey: [QueryKey.Strategies],
		queryFn: () => getStrategies(),
	});
	if (setupId === NO_STRATEGY) return "No strategy";
	const strategy = data?.find(({ id }) => String(id) === setupId);
	return strategy ? `Strategy: ${strategyLabel(strategy)}` : "Strategy";
}

function TagFilterText({ tags, match }: { tags: string; match?: TagMatch }) {
	const { data } = useTags();
	const ids = parseTagIds(tags) ?? [];
	const names = ids.flatMap(
		(id) => data?.find((tag) => tag.id === id)?.name ?? [],
	);
	if (!names.length) return `Tags: ${ids.length}`;
	return `Tags: ${names.join(match === TagMatch.All ? " and " : ", ")}`;
}

/** The filters that the row on Trades shows in its own controls. */
function FieldChips({
	filters,
	update,
}: {
	filters: JournalFilters;
	update: (patch: Partial<JournalFilters>) => void;
}) {
	const { symbol, setupId, side, status, mistake, confidence, tags } = filters;
	return (
		<>
			{symbol && filters.symbolMatch !== SymbolMatch.Exact && (
				<FilterChip
					clearLabel="Clear symbol filter"
					onClear={() => update({ symbol: undefined })}
				>
					Symbol: {symbol}
				</FilterChip>
			)}
			{setupId && (
				<FilterChip
					clearLabel="Clear strategy filter"
					onClear={() => update({ setupId: undefined })}
				>
					<StrategyFilterText setupId={setupId} />
				</FilterChip>
			)}
			{side && (
				<FilterChip
					clearLabel="Clear side filter"
					onClear={() => update({ side: undefined })}
				>
					Side: {TRADE_SIDE_LABEL[side]}
				</FilterChip>
			)}
			{status && (
				<FilterChip
					clearLabel="Clear status filter"
					onClear={() => update({ status: undefined })}
				>
					Status: {TRADE_STATUS_LABEL[status]}
				</FilterChip>
			)}
			{mistake && (
				<FilterChip
					clearLabel="Clear mistake filter"
					onClear={() => update({ mistake: undefined })}
				>
					Mistake: {mistake.split(",").map(mistakeLabel).join(", ")}
				</FilterChip>
			)}
			{confidence && (
				<FilterChip
					clearLabel="Clear confidence filter"
					onClear={() => update({ confidence: undefined })}
				>
					Confidence: {confidence.split(",").map(confidenceLabel).join(", ")}
				</FilterChip>
			)}
			{tags && (
				<FilterChip
					clearLabel="Clear tag filter"
					onClear={() => update({ tags: undefined, tagMatch: undefined })}
				>
					<TagFilterText tags={tags} match={filters.tagMatch} />
				</FilterChip>
			)}
		</>
	);
}

/** The active filters that the row on Trades cannot show, most of them from a link. Each one can be cleared. */
export function FilterChips({
	filters,
	onFiltersChange,
	hasAll = false,
}: FilterChipsProps & {
	/** For a page without the row: also the filters that have a control. */
	hasAll?: boolean;
}) {
	const update = (patch: Partial<JournalFilters>) =>
		onFiltersChange({ ...filters, ...patch });
	return (
		<div className="flex gap-2 overflow-x-auto [scrollbar-width:none] *:shrink-0 not-empty:py-1.5">
			<SavedViewChip
				filters={filters}
				onClear={() => update({ savedView: undefined })}
			/>
			{hasAll && <FieldChips filters={filters} update={update} />}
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
					<SessionFilterText session={filters.session} />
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
