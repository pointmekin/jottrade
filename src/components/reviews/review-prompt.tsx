import { type FocusEventHandler, useId, useState } from "react";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

/** One question and the answer of the trader. A written answer has no box until you point at it. */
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
	// Read once, so the box does not disappear while the first words are typed.
	const [wasWritten] = useState(value !== "");
	return (
		<div>
			<label className="block text-sm text-muted-foreground" htmlFor={id}>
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
					"mt-1 min-h-9",
					(wasWritten || readOnly) &&
						"-mx-2.5 w-[calc(100%+1.25rem)] resize-none border-transparent bg-transparent hover:border-input",
					readOnly && "hover:border-transparent",
					className,
				)}
				onChange={(event) => onChange(event.target.value)}
				onFocus={onFocus}
				onBlur={onBlur}
			/>
		</div>
	);
}
