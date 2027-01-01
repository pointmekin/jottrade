import { type ReactNode, useId } from "react";
import { MaskedInput } from "@/components/masked-input";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";

export function RuleGroup({
	title,
	children,
}: {
	title: string;
	children: ReactNode;
}) {
	return (
		<fieldset className="space-y-2 pt-3">
			<legend className="text-base font-medium">{title}</legend>
			{children}
		</fieldset>
	);
}

export function NumberField({
	label,
	value,
	onChange,
	integer = false,
	isAmount = false,
}: {
	label: string;
	value: string;
	onChange: (value: string) => void;
	integer?: boolean;
	isAmount?: boolean;
}) {
	const id = useId();
	return (
		<div className="space-y-1">
			<label className="block text-xs text-muted-foreground" htmlFor={id}>
				{label}
			</label>
			<MaskedInput
				id={id}
				isAmount={isAmount}
				inputMode={integer ? "numeric" : "decimal"}
				value={value}
				onChange={(event) => onChange(event.target.value)}
			/>
		</div>
	);
}

export function RuleBox({
	label,
	isOn,
	onChange,
	hintId,
}: {
	label: string;
	isOn: boolean;
	onChange: (isOn: boolean) => void;
	hintId?: string;
}) {
	return (
		<Label className="min-h-9 text-sm text-foreground pointer-coarse:min-h-11">
			<Checkbox
				checked={isOn}
				aria-describedby={hintId}
				onCheckedChange={(checked) => onChange(checked === true)}
			/>
			{label}
		</Label>
	);
}
