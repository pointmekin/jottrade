import { useId } from "react";
import { FIELD_CLASS } from "@/lib/field-class";
import { cn } from "@/lib/utils";

/** A question with a list of answers. It stays empty until there is an answer. */
export function CsvChoice<Value extends string>({
	label,
	detail,
	options,
	value,
	empty = "Choose…",
	isMissing = false,
	onChange,
}: {
	label: string;
	detail?: string;
	options: readonly (readonly [Value, string])[];
	value: Value | null;
	/** The text for no answer. */
	empty?: string;
	isMissing?: boolean;
	onChange: (value: Value | null) => void;
}) {
	const id = useId();
	return (
		<div className="min-w-0 space-y-1">
			<label htmlFor={id} className="block text-sm">
				{label}
				{isMissing && <span className="text-warning"> needed</span>}
			</label>
			<select
				id={id}
				aria-describedby={detail ? `${id}-detail` : undefined}
				className={cn(FIELD_CLASS, "w-full")}
				value={value ?? ""}
				onChange={(event) => onChange((event.target.value as Value) || null)}
			>
				<option value="">{empty}</option>
				{options.map(([option, text]) => (
					<option key={option} value={option}>
						{text}
					</option>
				))}
			</select>
			{detail && (
				<p
					id={`${id}-detail`}
					className="line-clamp-2 text-xs break-words text-muted-foreground"
				>
					{detail}
				</p>
			)}
		</div>
	);
}
