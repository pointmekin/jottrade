import { useQuery } from "@tanstack/react-query";
import { TagPicker } from "@/components/tags/tag-picker";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useTradeCounts } from "@/hooks/use-trade-counts";
import { NO_STRATEGY } from "@/lib/journal-search";
import { DEFAULT_PERIOD } from "@/lib/period";
import { strategyLabel } from "@/lib/playbook";
import { QueryKey } from "@/lib/query-keys";
import {
	MISTAKES,
	mistakeLabel,
	TRADE_CONFIDENCE_LABEL,
	TRADE_SIDE_LABEL,
	TRADE_STATUS_LABEL,
} from "@/lib/trade";
import { parseTagIds, TagMatch, type TradeTag } from "@/lib/trade-tag";
import { getStrategies } from "@/server/strategyActions";
import type { JournalFilters } from "./FilterBar";
import {
	FilterArrow,
	FilterMenu,
	type FilterOption,
	FilterPill,
} from "./filter-menu";

interface FilterFieldsProps {
	id: string;
	filters: JournalFilters;
	hasCounts: boolean;
	update: (patch: Partial<JournalFilters>) => void;
	onClear?: () => void;
}

type FilterField = {
	key: "setupId" | "side" | "status" | "mistake" | "confidence";
	label: string;
	isMulti?: boolean;
	options: FilterOption[];
};

const splitList = (value?: string) => (value ?? "").split(",").filter(Boolean);

const optionsOf = (labels: Record<string, string>): FilterOption[] =>
	Object.entries(labels).map(([value, label]) => ({ value, label }));

/** The five menus, with the number of trades that each option would leave. */
function useFilterFields(filters: JournalFilters, hasCounts: boolean) {
	const { data: strategies = [] } = useQuery({
		queryKey: [QueryKey.Strategies],
		queryFn: () => getStrategies(),
	});
	// An address can hold a mistake that is not on the list.
	const mistakes = new Set([...MISTAKES, ...splitList(filters.mistake)]);
	const fields: FilterField[] = [
		{
			key: "setupId",
			label: "Strategy",
			options: [
				...strategies.map((strategy) => ({
					value: String(strategy.id),
					label: strategyLabel(strategy),
				})),
				{ value: NO_STRATEGY, label: "No strategy" },
			],
		},
		{ key: "side", label: "Side", options: optionsOf(TRADE_SIDE_LABEL) },
		{ key: "status", label: "Status", options: optionsOf(TRADE_STATUS_LABEL) },
		{
			key: "mistake",
			label: "Mistake",
			isMulti: true,
			options: [...mistakes].map((value) => ({
				value,
				label: mistakeLabel(value),
			})),
		},
		{
			key: "confidence",
			label: "Confidence",
			isMulti: true,
			options: optionsOf(TRADE_CONFIDENCE_LABEL),
		},
	];
	const scopes = fields.flatMap(({ key, options, isMulti }) =>
		options.map(({ value }) => {
			// A second choice in the same menu adds its trades to those of the first.
			const chosen = isMulti ? splitList(filters[key]) : [];
			const values = new Set([...chosen, value]);
			return {
				search: {
					period: DEFAULT_PERIOD,
					...filters,
					[key]: [...values].join(","),
				},
			};
		}),
	);
	const counts = useTradeCounts(scopes, hasCounts);
	let index = 0;
	return fields.map((field) => ({
		...field,
		options: field.options.map((option) => ({
			...option,
			count: counts?.[index++],
		})),
	}));
}

const TAG_MATCH_TEXT = {
	[TagMatch.Any]: "Any of them",
	[TagMatch.All]: "All of them",
};

function TagFilter({
	filters,
	update,
}: Pick<FilterFieldsProps, "filters" | "update">) {
	const tagIds = parseTagIds(filters.tags) ?? [];
	const toggleTag = (tag: TradeTag) => {
		const next = tagIds.includes(tag.id)
			? tagIds.filter((id) => id !== tag.id)
			: [...tagIds, tag.id];
		update({ tags: next.join(",") || undefined });
	};
	return (
		<FilterPill
			label="Tag"
			isSet={tagIds.length > 0}
			onClear={() => update({ tags: undefined, tagMatch: undefined })}
		>
			<TagPicker
				canCreate={false}
				placeholder="Find a tag"
				selectedIds={tagIds}
				onSelect={toggleTag}
				trigger={
					<Button variant="ghost" className="gap-1 px-2">
						{tagIds.length ? `Tags: ${tagIds.length}` : "Tags"}
						{tagIds.length === 0 && <FilterArrow />}
					</Button>
				}
			/>
			{(tagIds.length > 1 || filters.tagMatch) && (
				<SegmentedControl
					label="A trade has"
					options={TAG_MATCH_TEXT}
					value={filters.tagMatch ?? TagMatch.Any}
					onChange={(value) =>
						update({ tagMatch: value === TagMatch.Any ? undefined : value })
					}
				/>
			)}
		</FilterPill>
	);
}

export function FilterFields({
	id,
	filters,
	hasCounts,
	update,
	onClear,
}: FilterFieldsProps) {
	const fields = useFilterFields(filters, hasCounts);
	return (
		<div
			id={id}
			className="order-last -mx-4 flex w-[calc(100%+2rem)] animate-in items-center overflow-x-auto px-0.5 pb-1 duration-200 ease-smooth [scrollbar-width:none] fade-in slide-in-from-top-1 *:shrink-0 md:-mx-2 md:w-[calc(100%+1rem)] md:flex-wrap md:gap-0.5 md:px-0 @5xl:order-none @5xl:mx-0 @5xl:w-auto @5xl:min-w-0 @5xl:flex-1 @5xl:pb-0 @5xl:slide-in-from-top-0 @5xl:slide-in-from-left-2"
		>
			{fields.map(({ key, label, isMulti, options }) => (
				<FilterMenu
					key={key}
					label={label}
					isMulti={isMulti}
					options={options}
					selected={splitList(filters[key])}
					onChange={(selected) =>
						update({ [key]: selected.join(",") || undefined })
					}
				/>
			))}
			<TagFilter filters={filters} update={update} />
			{onClear && (
				<Button variant="ghost" onClick={onClear}>
					Clear filters
				</Button>
			)}
		</div>
	);
}
