import { ChevronDown } from "lucide-react";
import { type ChangeEvent, type FormEvent, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import {
	PERIOD_PRESET_LABELS,
	PeriodPreset,
	type PeriodSelection,
} from "@/lib/period";
import {
	type DayRange,
	FIRST_DAY,
	isInLimits,
	LAST_DAY,
} from "@/lib/period-strip";

/** The presets without a button of their own. */
const MENU_PRESETS = [
	PeriodPreset.ThisMonth,
	PeriodPreset.LastMonth,
	PeriodPreset.YearToDate,
	PeriodPreset.LastYear,
	PeriodPreset.All,
];

const DATE_ERROR = {
	Empty: "Choose a first or a last day.",
	Invalid: "Enter a full, real date.",
	Year: "Use a year from 1970 to 2100.",
	Order: "The first day must be before the last day.",
} as const;

function CustomDates({
	shown,
	onSelect,
}: {
	shown: Partial<DayRange>;
	onSelect: (selection: PeriodSelection) => void;
}) {
	const id = useId();
	const [error, setError] = useState<string>();
	// The first day can arrive while the trader types, so it fills only a field that is not touched.
	const [typed, setTyped] = useState<Partial<DayRange>>({});
	const field = (name: keyof DayRange) => ({
		id: `${id}-${name}`,
		name,
		type: "date",
		min: FIRST_DAY,
		max: LAST_DAY,
		value: typed[name] ?? shown[name] ?? "",
		onChange: (event: ChangeEvent<HTMLInputElement>) =>
			setTyped({ ...typed, [name]: event.target.value }),
	});
	const submit = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		// The browser gives an incomplete date as an empty value, which would mean an open end.
		const inputs = [...event.currentTarget.querySelectorAll("input")];
		if (inputs.some((input) => input.validity.badInput))
			return setError(DATE_ERROR.Invalid);
		const form = new FormData(event.currentTarget);
		const from = String(form.get("from") ?? "") || undefined;
		const to = String(form.get("to") ?? "") || undefined;
		if (!from && !to) return setError(DATE_ERROR.Empty);
		if ([from, to].some((day) => day && !isInLimits(day)))
			return setError(DATE_ERROR.Year);
		if (from && to && from > to) return setError(DATE_ERROR.Order);
		onSelect({ preset: PeriodPreset.Custom, from, to });
	};
	return (
		<form noValidate onSubmit={submit} className="space-y-2 px-2 pt-3 pb-1">
			<p className="text-xs text-muted-foreground">Custom dates</p>
			<div className="grid grid-cols-[2.5rem_1fr] items-center gap-2">
				<Label htmlFor={`${id}-from`}>From</Label>
				<Input {...field("from")} />
				<Label htmlFor={`${id}-to`}>To</Label>
				<Input {...field("to")} />
			</div>
			{error && (
				<p role="alert" className="text-xs">
					{error}
				</p>
			)}
			<Button type="submit" variant="outline" className="w-full">
				Show these days
			</Button>
		</form>
	);
}

/** The dates on screen. Pressing them opens the other periods and the custom dates. */
export function PeriodMenu({
	label,
	preset,
	shown,
	onSelect,
}: {
	label: string;
	preset?: PeriodPreset;
	/** Without `from`, the first day is not known yet. */
	shown: Partial<DayRange>;
	onSelect: (selection: PeriodSelection) => void;
}) {
	const [isOpen, setIsOpen] = useState(false);
	const select = (selection: PeriodSelection) => {
		setIsOpen(false);
		onSelect(selection);
	};
	return (
		<Popover open={isOpen} onOpenChange={setIsOpen}>
			<PopoverTrigger className="touch-area -ml-1 inline-flex min-h-9 max-w-full items-center gap-1 rounded-sm px-1 text-left text-sm hover:bg-hover md:min-h-0">
				<span className="sr-only">Period: </span>
				{label}
				<ChevronDown className="size-3.5 shrink-0 text-faint" />
			</PopoverTrigger>
			<PopoverContent align="start" className="w-64 p-1.5">
				{MENU_PRESETS.map((option) => (
					<Button
						key={option}
						variant={option === preset ? "secondary" : "ghost"}
						className="w-full justify-start"
						aria-pressed={option === preset}
						onClick={() => select({ preset: option })}
					>
						{PERIOD_PRESET_LABELS[option]}
					</Button>
				))}
				<CustomDates shown={shown} onSelect={select} />
				<p className="px-2 pt-2 pb-1 text-xs text-faint">
					A closed trade counts on the day it closed. An open trade counts on
					the day it opened.
				</p>
			</PopoverContent>
		</Popover>
	);
}
