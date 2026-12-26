import { type FocusEventHandler, useId } from "react";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

/** One question and the answer of the trader. An empty answer that cannot change has no box. */
export function ReviewPrompt({
	fieldId,
	label,
	value,
	placeholder,
	readOnly,
	className,
	children,
	onChange,
	onFocus,
	onBlur,
}: {
	fieldId?: string;
	label: string;
	value: string;
	placeholder?: string;
	readOnly: boolean;
	className?: string;
	/** Between the question and the answer. */
	children?: React.ReactNode;
	onChange: (value: string) => void;
	onFocus?: FocusEventHandler;
	onBlur: () => void;
}) {
	const ownId = useId();
	const id = fieldId ?? ownId;
	return (
		<div>
			<label className="block text-sm font-medium" htmlFor={id}>
				{label}
			</label>
			{children}
			<Textarea
				id={id}
				value={value}
				placeholder={placeholder}
				readOnly={readOnly}
				maxLength={10000}
				className={cn(
					"mt-1.5 min-h-16",
					readOnly && "min-h-0 resize-none placeholder-shown:bg-transparent",
					className,
				)}
				onChange={(event) => onChange(event.target.value)}
				onFocus={onFocus}
				onBlur={onBlur}
			/>
		</div>
	);
}
