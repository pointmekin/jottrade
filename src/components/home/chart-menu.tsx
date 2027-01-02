import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LineUnit } from "@/lib/result-line";

export type ChartView = {
	unit: LineUnit;
	isNotesOn: boolean;
	isDropOn: boolean;
};

/** The chart behind the menu changes at once, so the menu stays open for the next choice. */
const stayOpen = (event: Event) => event.preventDefault();

/** What the chart shows. Without the journal, it has no notes and no R. */
export function ChartMenu({
	view,
	hasJournal,
	onChange,
}: {
	view: ChartView;
	hasJournal: boolean;
	onChange: (patch: Partial<ChartView>) => void;
}) {
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button variant="outline">
					Chart
					<ChevronDown aria-hidden className="text-faint" />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end" className="w-44">
				<DropdownMenuRadioGroup
					aria-label="The line shows"
					value={view.unit}
					onValueChange={(unit) => onChange({ unit: unit as LineUnit })}
				>
					<DropdownMenuRadioItem value={LineUnit.Money} onSelect={stayOpen}>
						Result
					</DropdownMenuRadioItem>
					{hasJournal && (
						<DropdownMenuRadioItem value={LineUnit.R} onSelect={stayOpen}>
							Result in R
						</DropdownMenuRadioItem>
					)}
					<DropdownMenuRadioItem value={LineUnit.Balance} onSelect={stayOpen}>
						Balance
					</DropdownMenuRadioItem>
				</DropdownMenuRadioGroup>
				<DropdownMenuSeparator />
				{hasJournal && (
					<DropdownMenuCheckboxItem
						checked={view.isNotesOn}
						onSelect={stayOpen}
						onCheckedChange={(isNotesOn) => onChange({ isNotesOn })}
					>
						Notes
					</DropdownMenuCheckboxItem>
				)}
				<DropdownMenuCheckboxItem
					checked={view.isDropOn}
					onSelect={stayOpen}
					onCheckedChange={(isDropOn) => onChange({ isDropOn })}
				>
					Drop from peak
				</DropdownMenuCheckboxItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
