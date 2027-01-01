import {
	type ComponentProps,
	type Ref,
	useImperativeHandle,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { Input } from "@/components/ui/input";
import { useMoney } from "@/hooks/use-money";
import { HIDDEN_AMOUNT } from "@/lib/currency";

/** A field of a form that is always open. While the amounts are hidden, an amount shows only while the trader edits it. */
export function MaskedInput({
	isAmount = true,
	value,
	onFocus,
	onBlur,
	ref,
	...props
}: Omit<ComponentProps<typeof Input>, "value" | "ref"> & {
	isAmount?: boolean;
	value: string;
	ref?: Ref<HTMLInputElement>;
}) {
	const { isHidden } = useMoney();
	const [isFocused, setIsFocused] = useState(false);
	const canMask = isAmount && isHidden;
	const isMasked = canMask && !isFocused && value !== "";
	const inputRef = useRef<HTMLInputElement>(null);
	useImperativeHandle(ref, () => inputRef.current as HTMLInputElement, []);
	useLayoutEffect(() => {
		// The amount replaces the dots and drops the selection of a Tab press. Typing would then add to the amount.
		if (canMask && isFocused) inputRef.current?.select();
	}, [canMask, isFocused]);
	return (
		<Input
			{...props}
			ref={inputRef}
			value={isMasked ? HIDDEN_AMOUNT : value}
			onFocus={(event) => {
				setIsFocused(true);
				onFocus?.(event);
			}}
			onBlur={(event) => {
				setIsFocused(false);
				onBlur?.(event);
			}}
		/>
	);
}
