import { Plus } from "lucide-react";
import { TagChip } from "@/components/tags/tag-chip";
import { TagPicker } from "@/components/tags/tag-picker";
import { Button } from "@/components/ui/button";
import { useBulkEdit } from "@/hooks/use-bulk-edit";
import type { Trade } from "@/lib/trade";
import { BulkTradeAction, type TradeTag } from "@/lib/trade-tag";
import { cn } from "@/lib/utils";

export function TradeTags({ trade }: { trade: Trade }) {
	const edit = useBulkEdit({ notify: false });
	const tags = trade.tags ?? [];
	const selectedIds = tags.map((tag) => tag.id);
	const change = (
		action: typeof BulkTradeAction.AddTags | typeof BulkTradeAction.RemoveTags,
		tag: TradeTag,
	) =>
		edit.mutate({ tradeIds: [trade.id], change: { action, tagIds: [tag.id] } });
	const toggle = (tag: TradeTag) =>
		change(
			selectedIds.includes(tag.id)
				? BulkTradeAction.RemoveTags
				: BulkTradeAction.AddTags,
			tag,
		);

	return (
		<section aria-label="Tags" className="flex flex-wrap items-center gap-1.5">
			{tags.length > 0 && (
				<ul className="flex flex-wrap gap-1.5" aria-label="Trade tags">
					{tags.map((tag) => (
						<li key={tag.id}>
							<TagChip
								tag={tag}
								onRemove={() => change(BulkTradeAction.RemoveTags, tag)}
							/>
						</li>
					))}
				</ul>
			)}
			<TagPicker
				align="start"
				selectedIds={selectedIds}
				onSelect={toggle}
				trigger={
					<Button
						variant="ghost"
						size="sm"
						className={cn(!tags.length && "-ml-[7px]")}
						disabled={edit.isPending}
					>
						<Plus className="size-3.5" /> Add tag
					</Button>
				}
			/>
		</section>
	);
}
