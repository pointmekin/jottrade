import { useId } from "react";
import { useFormContext } from "react-hook-form";
import {
	FormControl,
	FormField,
	FormItem,
	FormLabel,
	FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { TradeCaptureValues } from "@/lib/trade-capture";

type RiskFieldName =
	| "initialStopPrice"
	| "entryQuoteToAccountRate"
	| "balanceAccount"
	| "confirmedUnitQuoteCurrency"
	| "pointValue"
	| "tickSize";

export function RiskInput({
	name,
	label,
	value,
	onChange,
	isInvalid,
	errorId,
	error,
}: {
	name: RiskFieldName;
	label: string;
	value: string;
	onChange: (value: string) => void;
	/** An error that depends on other fields. `errorId` names its sentence. */
	isInvalid?: boolean;
	errorId?: string;
	/** The message of a field that is not in a trade form. */
	error?: string;
}) {
	const form = useFormContext<TradeCaptureValues>();
	const id = useId();
	const isQuote = name === "confirmedUnitQuoteCurrency";
	const inputProps = {
		inputMode: isQuote ? ("text" as const) : ("decimal" as const),
		maxLength: isQuote ? 3 : undefined,
		placeholder: isQuote ? "e.g. USD" : undefined,
		value,
		onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
			onChange(event.target.value),
		...(isInvalid && { "aria-invalid": true, "aria-describedby": errorId }),
	};
	if (!form)
		return (
			<div className="space-y-1.5">
				<Label htmlFor={id}>{label}</Label>
				<Input
					{...inputProps}
					{...(error && {
						"aria-invalid": true,
						"aria-describedby": `${id}-error`,
					})}
					id={id}
				/>
				{error && (
					<p id={`${id}-error`} role="alert" className="text-sm text-warning">
						{error}
					</p>
				)}
			</div>
		);
	return (
		<FormField
			control={form.control}
			name={name}
			render={({ field }) => (
				<FormItem>
					<FormLabel>{label}</FormLabel>
					<FormControl>
						<Input
							{...inputProps}
							name={field.name}
							ref={field.ref}
							onBlur={field.onBlur}
						/>
					</FormControl>
					<FormMessage role="alert" />
				</FormItem>
			)}
		/>
	);
}
