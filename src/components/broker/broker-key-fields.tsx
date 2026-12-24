import type { Control, FieldPath, FieldValues } from "react-hook-form";
import {
	FormControl,
	FormField,
	FormItem,
	FormLabel,
	FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Broker } from "@/lib/broker";
import type { BrokerKeyInput } from "@/lib/broker-connection";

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
					<FormLabel className="text-xs text-muted-foreground">
						{label}
					</FormLabel>
					<FormControl>
						<Input
							type={isSecret ? "password" : "text"}
							// "new-password" stops a browser from filling in the JotTrade password.
							autoComplete={isSecret ? "new-password" : "off"}
							spellCheck={false}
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

const SECRET_LABELS: Record<Broker, string> = {
	[Broker.Exness]: "Private signing key",
	[Broker.Binance]: "Secret key",
};

export function BrokerKeyInputs<T extends BrokerKeyInput>({
	control,
	broker,
}: {
	control: Control<T>;
	broker: Broker;
}) {
	return (
		<>
			<BrokerTextField
				control={control}
				name={"apiKey" as FieldPath<T>}
				label="API key"
			/>
			<BrokerTextField
				control={control}
				name={"privateKey" as FieldPath<T>}
				label={SECRET_LABELS[broker]}
				isSecret
			/>
		</>
	);
}

const Term = ({ children }: { children: React.ReactNode }) => (
	<strong className="font-medium text-foreground">{children}</strong>
);

export function BrokerKeySteps({ broker }: { broker: Broker }) {
	return (
		<ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
			{broker === Broker.Binance ? <BinanceSteps /> : <ExnessSteps />}
		</ol>
	);
}

function ExnessSteps() {
	return (
		<>
			<li>In your Exness Personal Area, open API Management.</li>
			<li>
				Create a key. Under Trading, choose <Term>Read-only</Term> and select
				the trading account.
			</li>
			<li>Copy the API key and the private signing key to this form.</li>
		</>
	);
}

function BinanceSteps() {
	return (
		<>
			<li>
				In Binance, open your Futures account first. A key from before that
				cannot read it.
			</li>
			<li>
				Open API Management and create a <Term>System generated</Term> key.
			</li>
			<li>
				Keep only <Term>Enable Reading</Term> on, and leave the IP access
				unrestricted.
			</li>
			<li>Copy the API key and the secret key to this form.</li>
		</>
	);
}
