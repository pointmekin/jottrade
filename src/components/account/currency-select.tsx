import type { ComponentProps } from "react";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { currencySymbol, SUPPORTED_CURRENCIES } from "@/lib/currency";

const CODES: readonly string[] = SUPPORTED_CURRENCIES;

/** The other props go to the button, so `FormControl` can name it. */
export function CurrencySelect({
	label,
	value,
	without,
	onChange,
	...trigger
}: {
	label: string;
	value: string;
	/** A code that is no choice. */
	without?: string;
	onChange?: (code: string) => void;
} & Omit<ComponentProps<typeof SelectTrigger>, "value" | "onChange">) {
	// A broker account can have a currency that is not in the list.
	const codes = value && !CODES.includes(value) ? [value, ...CODES] : CODES;
	return (
		<Select value={value} onValueChange={onChange}>
			<SelectTrigger className="w-full" aria-label={label} {...trigger}>
				<SelectValue placeholder="Choose a currency" />
			</SelectTrigger>
			<SelectContent>
				{codes
					.filter((code) => code !== without)
					.map((code) => (
						<SelectItem key={code} value={code}>
							{currencySymbol(code)} {code}
						</SelectItem>
					))}
			</SelectContent>
		</Select>
	);
}
