import { ChevronDown, X } from "lucide-react";
import type { ReactNode } from "react";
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
import { cn } from "@/lib/utils";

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

/** Says that the word opens a menu. The cross takes its place when the filter is set. */
export const FilterArrow = () => <ChevronDown className="size-3 text-faint" />;

/** A filled choice. An edge, the value and a cross mark a filter that is set. */
export function FilterPill({
	label,
	isSet,
	onClear,
	children,
}: {
	label: string;
	isSet: boolean;
	onClear: () => void;
	children: ReactNode;
}) {
	return (
		<div
			className={cn(
				"flex items-center rounded-md bg-field transition-colors duration-150 [&>button]:hover:bg-pressed",
				isSet &&
					"bg-pressed font-medium ring-1 ring-edge ring-inset [&>button]:text-foreground",
			)}
		>
			{children}
			{isSet && (
				<Button
					variant="ghost"
					size="icon-sm"
					aria-label={`Clear ${label.toLowerCase()} filter`}
					className="mr-0.5 animate-in fade-in zoom-in-75 duration-150"
					onClick={onClear}
				>
					<X className="size-3" />
				</Button>
			)}
		</div>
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
		<FilterPill
			label={label}
			isSet={selected.length > 0}
			onClear={() => onChange([])}
		>
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button variant="ghost" className="max-w-60 gap-1 px-2">
						<span className="truncate">
							{chosen.length > 0
								? `${label}: ${chosen.map((option) => option.label).join(", ")}`
								: label}
						</span>
						{chosen.length === 0 && <FilterArrow />}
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
		</FilterPill>
	);
}
