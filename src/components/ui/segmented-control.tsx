import { useId } from "react";
import { cn } from "@/lib/utils";

/** Two to five short options for the same thing. The arrow keys change the choice. */
export function SegmentedControl<T extends string>({
	label,
	options,
	value,
	onChange,
	className,
}: {
	label: string;
	options: Record<T, string> | Partial<Record<T, string>>;
	value: T;
	onChange: (value: T) => void;
	className?: string;
}) {
	const name = useId();
	const entries = Object.entries(options) as [T, string][];
	const index = entries.findIndex(([option]) => option === value);
	return (
		<div
			role="radiogroup"
			aria-label={label}
			className={cn(
				"relative isolate grid h-8 auto-cols-fr grid-flow-col rounded-md bg-field p-0.5 pointer-coarse:h-10",
				className,
			)}
		>
			{index >= 0 && (
				<span
					aria-hidden
					className="absolute inset-y-0.5 left-0.5 -z-1 rounded-sm bg-pressed transition-transform duration-250 ease-smooth"
					style={{
						width: `calc((100% - 4px) / ${entries.length})`,
						transform: `translateX(${index * 100}%)`,
					}}
				/>
			)}
			{entries.map(([option, text]) => (
				<label
					key={option}
					className="flex cursor-pointer whitespace-nowrap items-center justify-center rounded-sm px-2.5 text-xs text-muted-foreground transition-colors hover:text-foreground has-checked:text-foreground has-disabled:pointer-events-none has-focus-visible:ring-2 has-focus-visible:ring-ring pointer-coarse:text-sm"
				>
					<input
						type="radio"
						name={name}
						value={option}
						checked={option === value}
						onChange={() => onChange(option)}
						className="sr-only"
					/>
					{text}
				</label>
			))}
		</div>
	);
}
