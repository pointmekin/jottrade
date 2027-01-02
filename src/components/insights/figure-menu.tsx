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
import {
	FIGURES,
	FigureStep,
	type FigureView,
	figureViewText,
	STEPS,
	TimeFigure,
} from "@/lib/figure-over-time";

/** The chart behind the menu changes at once, so the menu stays open for the next choice. */
const stayOpen = (event: Event) => event.preventDefault();

/** What the chart over time shows. The button names the choice. */
export function FigureMenu({
	view,
	onChange,
}: {
	view: FigureView;
	onChange: (patch: Partial<FigureView>) => void;
}) {
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button variant="outline">
					{figureViewText(view)}
					<ChevronDown aria-hidden className="text-faint" />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end" className="w-44">
				<DropdownMenuRadioGroup
					aria-label="Figure"
					value={view.figure}
					onValueChange={(figure) => onChange({ figure: figure as TimeFigure })}
				>
					{Object.values(TimeFigure).map((figure) => (
						<DropdownMenuRadioItem
							key={figure}
							value={figure}
							onSelect={stayOpen}
						>
							{FIGURES[figure]}
						</DropdownMenuRadioItem>
					))}
				</DropdownMenuRadioGroup>
				<DropdownMenuSeparator />
				<DropdownMenuRadioGroup
					aria-label="One point for each"
					value={view.step}
					onValueChange={(step) => onChange({ step: step as FigureStep })}
				>
					{Object.values(FigureStep).map((step) => (
						<DropdownMenuRadioItem key={step} value={step} onSelect={stayOpen}>
							{STEPS[step]}
						</DropdownMenuRadioItem>
					))}
				</DropdownMenuRadioGroup>
				<DropdownMenuSeparator />
				<DropdownMenuCheckboxItem
					checked={view.isTable}
					onSelect={stayOpen}
					onCheckedChange={(isTable) => onChange({ isTable })}
				>
					Show as a table
				</DropdownMenuCheckboxItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
