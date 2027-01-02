import { useId } from "react";
import { cn } from "@/lib/utils";

/** Two to six short options for the same thing. The arrow keys change the choice. */
export function SegmentedControl<T extends string>({
	label,
	options,
	value,
	onChange,
	isWrapped = false,
	className,
}: {
	label: string;
	options: Record<T, string> | Partial<Record<T, string>>;
	value: T;
	onChange: (value: T) => void;
	/** Three in a row on a phone, where one row is too narrow for all options. */
	isWrapped?: boolean;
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
				"relative isolate grid auto-cols-fr rounded-md bg-field p-0.5",
				isWrapped
					? "max-sm:auto-rows-[2.75rem] max-sm:grid-cols-3 sm:h-8 sm:grid-flow-col sm:pointer-coarse:h-10"
					: "h-8 grid-flow-col pointer-coarse:h-10",
				className,
			)}
		>
			{index >= 0 && (
				<span
					aria-hidden
					className={cn(
						"absolute inset-y-0.5 left-0.5 -z-1 rounded-sm bg-pressed transition-transform duration-250 ease-smooth",
						isWrapped && "max-sm:hidden",
					)}
					style={{
						width: `calc((100% - 4px) / ${entries.length})`,
						transform: `translateX(${index * 100}%)`,
					}}
				/>
			)}
			{entries.map(([option, text]) => (
				<label
					key={option}
					className={cn(
						"flex cursor-pointer whitespace-nowrap items-center justify-center rounded-sm px-2.5 text-xs text-muted-foreground transition-colors hover:text-foreground has-checked:text-foreground has-disabled:pointer-events-none has-focus-visible:ring-2 has-focus-visible:ring-ring pointer-coarse:text-sm",
						isWrapped && "max-sm:has-checked:bg-pressed",
					)}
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
