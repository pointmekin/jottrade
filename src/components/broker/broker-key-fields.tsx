import type { Control, FieldPath, FieldValues } from "react-hook-form";
import {
	FormControl,
	FormField,
	FormItem,
	FormLabel,
	FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";

export function BrokerTextField<T extends FieldValues>({
	control,
	name,
	label,
	isSecret = false,
	...input
}: {
	control: Control<T>;
	name: FieldPath<T>;
	label: string;
	isSecret?: boolean;
	placeholder?: string;
	inputMode?: "numeric";
}) {
	return (
		<FormField
			control={control}
			name={name}
			render={({ field }) => (
				<FormItem className="space-y-1.5">
					<FormLabel className="field-label">{label}</FormLabel>
					<FormControl>
						<Input
							type={isSecret ? "password" : "text"}
							// "new-password" stops a browser from filling in the JotTrade password.
							autoComplete={isSecret ? "new-password" : "off"}
							spellCheck={false}
							className="font-data"
							{...input}
							{...field}
						/>
					</FormControl>
					<FormMessage className="text-xs text-destructive" />
				</FormItem>
			)}
		/>
	);
}

export function BrokerKeySteps() {
	return (
		<ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
			<li>In your Exness Personal Area, open API Management.</li>
			<li>
				Create a key. Under Trading, choose{" "}
				<strong className="font-medium text-foreground">Read-only</strong> and
				select the trading account.
			</li>
			<li>Copy the API key and the private signing key to this form.</li>
		</ol>
	);
}
