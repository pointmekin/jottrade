import { type FocusEventHandler, useId } from "react";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

/** One question and the answer of the trader. An answer that cannot change has no box. */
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
					readOnly &&
						"mt-0 min-h-0 resize-none border-transparent bg-transparent px-0 hover:border-transparent",
					className,
				)}
				onChange={(event) => onChange(event.target.value)}
				onFocus={onFocus}
				onBlur={onBlur}
			/>
		</div>
	);
}
