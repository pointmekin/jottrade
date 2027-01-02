import { ListFilter } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { useFilterControls } from "@/hooks/use-filter-controls";
import { useIsMobile } from "@/hooks/use-mobile";
import type { FilterChipsProps } from "./FilterBar";
import { FilterFields } from "./filter-fields";
import { SavedViewsMenu } from "./saved-views-menu";
import { SymbolSearch } from "./symbol-search";

/** The filters and the saved views behind one button, for a page that is not the list of trades. Its `FilterChips` need `hasAll`. */
export function FilterButton({ filters, onFiltersChange }: FilterChipsProps) {
	const { update, symbolInput, setSymbolInput, activeCount, clearAll } =
		useFilterControls({ filters, onFiltersChange });
	const isMobile = useIsMobile();
	return (
		<Popover>
			<PopoverTrigger asChild>
				<Button
					variant="outline"
					className="max-md:size-10 max-md:px-0 data-[state=open]:bg-pressed"
				>
					<ListFilter strokeWidth={1.5} />
					<span className="max-md:sr-only">Filter</span>
				</Button>
			</PopoverTrigger>
			<PopoverContent
				align="end"
				aria-label="Filters"
				collisionPadding={16}
				onOpenAutoFocus={(event) => {
					if (!isMobile) return;
					// A focus on the search would open the keyboard of the phone over the filters.
					event.preventDefault();
					if (event.currentTarget instanceof HTMLElement)
						event.currentTarget.focus();
				}}
				className="w-88 max-w-[calc(100vw-2rem)] space-y-3 p-3"
			>
				<SymbolSearch value={symbolInput} onChange={setSymbolInput} />
				<FilterFields
					className="flex flex-wrap gap-1.5"
					filters={filters}
					update={update}
				/>
				<div className="flex items-center justify-between gap-2 border-t pt-3">
					<SavedViewsMenu filters={filters} update={update} />
					{activeCount > 0 && (
						<Button variant="ghost" onClick={clearAll}>
							Clear filters
						</Button>
					)}
				</div>
			</PopoverContent>
		</Popover>
	);
}
