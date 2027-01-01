import { useQuery } from "@tanstack/react-query";
import {
	CheckCheck,
	ChevronDown,
	Layers,
	Tag,
	TagsIcon,
	X,
} from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { TagPicker } from "@/components/tags/tag-picker";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useBulkEdit } from "@/hooks/use-bulk-edit";
import { useGroupBrokerRows } from "@/hooks/use-group-positions";
import { QueryKey } from "@/lib/query-keys";
import {
	TRADE_CONFIDENCE_LABEL,
	type Trade,
	TradeConfidence,
} from "@/lib/trade";
import {
	BULK_EDIT_LIMIT,
	BulkTradeAction,
	type BulkTradeChange,
} from "@/lib/trade-tag";
import { getStrategies } from "@/server/strategyActions";
import { DuplicateTradeButton } from "./duplicate-trade-button";

interface BulkEditBarProps {
	selectedIds: number[];
	matchingTotal: number;
	isSelectingAll: boolean;
	/** Not set when the whole page is selected. */
	onSelectPage?: () => void;
	onSelectAllMatching: () => void;
	onClear: () => void;
	/** The trade, when one is selected and it is on this page. */
	onlyTrade?: Trade;
}

function ActionButton({
	children,
	...props
}: ComponentProps<typeof Button> & { children: ReactNode }) {
	return (
		<Button variant="ghost" size="sm" {...props}>
			{children}
		</Button>
	);
}

function SelectAllMatching({
	count,
	total,
	isLoading,
	onSelect,
}: {
	count: number;
	total: number;
	isLoading: boolean;
	onSelect: () => void;
}) {
	if (count >= total) return null;
	if (total > BULK_EDIT_LIMIT)
		return (
			<span className="text-xs text-muted-foreground">
				{`${total} match. Narrow the filter to edit more than one page at a time (limit ${BULK_EDIT_LIMIT}).`}
			</span>
		);
	return (
		<Button
			variant="link"
			size="sm"
			className="px-1"
			disabled={isLoading}
			onClick={onSelect}
		>
			{isLoading ? "Selecting…" : `Select all ${total}`}
			{!isLoading && <span className="max-md:sr-only"> matching</span>}
		</Button>
	);
}

export function BulkEditBar({
	selectedIds,
	matchingTotal,
	isSelectingAll,
	onSelectPage,
	onSelectAllMatching,
	onClear,
	onlyTrade,
}: BulkEditBarProps) {
	const edit = useBulkEdit();
	const group = useGroupBrokerRows();
	const { data: strategies = [], isSuccess: hasStrategies } = useQuery({
		queryKey: [QueryKey.Strategies],
		queryFn: () => getStrategies(),
		select: (rows) => rows.filter((strategy) => !strategy.archivedAt),
	});
	const count = selectedIds.length;
	// A finished edit can move trades out of the filtered view, so the selection
	// starts again rather than keep trades the user can no longer see.
	const apply = (change: BulkTradeChange) =>
		edit.mutate({ tradeIds: selectedIds, change }, { onSettled: onClear });
	const isBusy = edit.isPending || group.isPending || count === 0;

	return (
		<section
			aria-label="Bulk edit selected trades"
			className="motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150"
		>
			<div className="flex min-h-12 flex-wrap items-center gap-1 py-1.5">
				<p className="mr-1 text-sm font-medium" aria-live="polite">
					<span className="tabular-nums">{count}</span> selected
				</p>
				{onSelectPage && (
					<Button
						variant="link"
						size="sm"
						className="px-1 @2xl:hidden"
						onClick={onSelectPage}
					>
						Select this page
					</Button>
				)}
				<SelectAllMatching
					count={count}
					total={matchingTotal}
					isLoading={isSelectingAll}
					onSelect={onSelectAllMatching}
				/>
				<ActionButton
					aria-label="Clear selection"
					className="ml-auto md:order-last md:ml-0"
					onClick={onClear}
				>
					<X className="size-3.5" />
				</ActionButton>
				<div className="-mx-1 flex w-full items-center gap-0.5 overflow-x-auto [scrollbar-width:none] md:mx-0 md:ml-auto md:w-auto md:flex-wrap">
					<TagPicker
						align="end"
						selectedIds={[]}
						onSelect={(tag) =>
							apply({ action: BulkTradeAction.AddTags, tagIds: [tag.id] })
						}
						trigger={
							<ActionButton disabled={isBusy}>
								<Tag className="size-3.5" /> Add tag
							</ActionButton>
						}
					/>
					<TagPicker
						align="end"
						canCreate={false}
						placeholder="Find a tag to remove"
						selectedIds={[]}
						onSelect={(tag) =>
							apply({ action: BulkTradeAction.RemoveTags, tagIds: [tag.id] })
						}
						trigger={
							<ActionButton disabled={isBusy}>
								<TagsIcon className="size-3.5" /> Remove tag
							</ActionButton>
						}
					/>
					<DropdownMenu>
						<DropdownMenuTrigger asChild>
							<ActionButton disabled={isBusy || !hasStrategies}>
								Strategy <ChevronDown className="size-3.5" />
							</ActionButton>
						</DropdownMenuTrigger>
						<DropdownMenuContent align="end">
							{strategies.map((strategy) => (
								<DropdownMenuItem
									key={strategy.id}
									onSelect={() =>
										apply({
											action: BulkTradeAction.SetStrategy,
											setupId: strategy.id,
										})
									}
								>
									{strategy.name}
								</DropdownMenuItem>
							))}
							{strategies.length > 0 && <DropdownMenuSeparator />}
							<DropdownMenuItem
								onSelect={() =>
									apply({ action: BulkTradeAction.SetStrategy, setupId: null })
								}
							>
								No strategy
							</DropdownMenuItem>
						</DropdownMenuContent>
					</DropdownMenu>
					<DropdownMenu>
						<DropdownMenuTrigger asChild>
							<ActionButton disabled={isBusy}>
								Confidence <ChevronDown className="size-3.5" />
							</ActionButton>
						</DropdownMenuTrigger>
						<DropdownMenuContent align="end">
							{Object.values(TradeConfidence).map((confidence) => (
								<DropdownMenuItem
									key={confidence}
									onSelect={() =>
										apply({ action: BulkTradeAction.SetConfidence, confidence })
									}
								>
									{TRADE_CONFIDENCE_LABEL[confidence]}
								</DropdownMenuItem>
							))}
							<DropdownMenuSeparator />
							<DropdownMenuItem
								onSelect={() =>
									apply({
										action: BulkTradeAction.SetConfidence,
										confidence: null,
									})
								}
							>
								Clear confidence
							</DropdownMenuItem>
						</DropdownMenuContent>
					</DropdownMenu>
					<ActionButton
						disabled={isBusy}
						onClick={() => apply({ action: BulkTradeAction.MarkReviewed })}
					>
						<CheckCheck className="size-3.5" /> Mark reviewed
					</ActionButton>
					{onlyTrade && (
						<DuplicateTradeButton trade={onlyTrade} variant="ghost" size="sm" />
					)}
					{count > 1 && (
						<ActionButton
							disabled={isBusy}
							onClick={() => group.mutate(selectedIds, { onSuccess: onClear })}
						>
							<Layers className="size-3.5" /> Group as one position
						</ActionButton>
					)}
				</div>
			</div>
		</section>
	);
}
