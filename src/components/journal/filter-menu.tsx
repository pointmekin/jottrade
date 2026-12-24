import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { plural } from "@/lib/risk-rule-format";

export type FilterOption = { value: string; label: string; count?: number };

/** How many trades the option would leave. */
export function OptionCount({ count }: { count?: number }) {
	if (count === undefined) return null;
	return (
		<span className="ml-auto pl-4 text-xs text-faint tabular-nums">
			<span aria-hidden>{count}</span>
			<span className="sr-only">, {plural(count, "trade")}</span>
		</span>
	);
}

/** One filter: its name, or its value when it is set. */
export function FilterMenu({
	label,
	options,
	selected,
	isMulti = false,
	onChange,
}: {
	label: string;
	options: FilterOption[];
	selected: string[];
	isMulti?: boolean;
	onChange: (selected: string[]) => void;
}) {
	const picked = new Set(selected);
	const chosen = options.filter(({ value }) => picked.has(value));
	const toggle = (value: string) => {
		if (picked.has(value))
			return onChange(selected.filter((item) => item !== value));
		return onChange(isMulti ? [...selected, value] : [value]);
	};
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button variant="outline" className="max-w-60">
					<span className="truncate">
						{chosen.length > 0
							? `${label}: ${chosen.map((option) => option.label).join(", ")}`
							: label}
					</span>
					<ChevronDown className="size-3.5 text-muted-foreground" />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent
				align="start"
				className="max-h-80 min-w-44 overflow-y-auto"
			>
				{options.map((option) => (
					<DropdownMenuCheckboxItem
						key={option.value}
						checked={picked.has(option.value)}
						onCheckedChange={() => toggle(option.value)}
						onSelect={(event) => {
							if (isMulti) event.preventDefault();
						}}
					>
						<span className="truncate">{option.label}</span>
						<OptionCount count={option.count} />
					</DropdownMenuCheckboxItem>
				))}
				{selected.length > 0 && (
					<>
						<DropdownMenuSeparator />
						<DropdownMenuItem inset onSelect={() => onChange([])}>
							Clear
						</DropdownMenuItem>
					</>
				)}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
