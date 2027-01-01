import {
	type ReactNode,
	useId,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useMoney } from "@/hooks/use-money";
import { HIDDEN_AMOUNT } from "@/lib/currency";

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
	const { isHidden } = useMoney();
	const [isFocused, setIsFocused] = useState(false);
	// This form is always open, so a saved limit shows only while the trader edits it.
	const canMask = isAmount && isHidden;
	const isMasked = canMask && !isFocused && value !== "";
	const inputRef = useRef<HTMLInputElement>(null);
	useLayoutEffect(() => {
		// The limit replaces the dots and drops the selection of a Tab press. Typing would then add to the limit.
		if (canMask && isFocused) inputRef.current?.select();
	}, [canMask, isFocused]);
	return (
		<div className="space-y-1">
			<label className="block text-xs text-muted-foreground" htmlFor={id}>
				{label}
			</label>
			<Input
				id={id}
				ref={inputRef}
				inputMode={integer ? "numeric" : "decimal"}
				value={isMasked ? HIDDEN_AMOUNT : value}
				onFocus={() => setIsFocused(true)}
				onBlur={() => setIsFocused(false)}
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
