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
	return (
		<div
			role="radiogroup"
			aria-label={label}
			className={cn(
				"flex h-8 rounded-md bg-secondary p-0.5 pointer-coarse:h-10",
				className,
			)}
		>
			{(Object.entries(options) as [T, string][]).map(([option, text]) => (
				<label
					key={option}
					className="flex flex-1 cursor-pointer items-center justify-center rounded-sm px-2.5 text-xs text-muted-foreground transition-colors hover:text-foreground has-checked:bg-pressed has-checked:text-foreground has-disabled:pointer-events-none has-focus-visible:ring-2 has-focus-visible:ring-ring pointer-coarse:text-sm"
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
