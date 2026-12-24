import type { Control, UseFormReturn } from "react-hook-form";
import { FoldedFields } from "@/components/folded-fields";
import {
	FormControl,
	FormField,
	FormItem,
	FormLabel,
	FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ACCOUNT_KIND_LABELS, AccountKind } from "@/lib/account";
import { currencySymbol, SUPPORTED_CURRENCIES } from "@/lib/currency";
import { cn } from "@/lib/utils";
import type { AccountFormValues } from "./account-form-schema";

type AccountControl = Control<AccountFormValues>;

function NameField({ control }: { control: AccountControl }) {
	return (
		<FormField
			control={control}
			name="name"
			render={({ field }) => (
				<FormItem className="space-y-1.5">
					<Label>Name</Label>
					<FormControl>
						<Input placeholder="Exness Standard" {...field} />
					</FormControl>
					<FormMessage className="text-xs text-warning" />
				</FormItem>
			)}
		/>
	);
}

function DescriptionField({ control }: { control: AccountControl }) {
	return (
		<FormField
			control={control}
			name="description"
			render={({ field }) => (
				<FormItem className="space-y-1.5">
					<Label>Description</Label>
					<FormControl>
						<Textarea
							placeholder="Optional. Broker, purpose, notes…"
							className="resize-none"
							{...field}
						/>
					</FormControl>
					<FormMessage className="text-xs text-warning" />
				</FormItem>
			)}
		/>
	);
}

function KindField({ control }: { control: AccountControl }) {
	return (
		<FormField
			control={control}
			name="kind"
			render={({ field }) => (
				<FormItem className="space-y-1.5">
					<Label>Type</Label>
					<FormControl>
						<fieldset
							aria-label="Account type"
							className="grid grid-cols-2 gap-2 border-0 p-0"
						>
							{[AccountKind.Real, AccountKind.Demo].map((value) => (
								<button
									key={value}
									type="button"
									aria-pressed={field.value === value}
									onClick={() => field.onChange(value)}
									className={cn(
										"flex h-[30px] items-center justify-center rounded-md text-sm transition-colors pointer-coarse:h-10",
										field.value === value
											? "bg-pressed text-foreground"
											: "text-muted-foreground hover:bg-hover hover:text-foreground",
									)}
								>
									{ACCOUNT_KIND_LABELS[value]}
								</button>
							))}
						</fieldset>
					</FormControl>
					<FormMessage className="text-xs text-warning" />
				</FormItem>
			)}
		/>
	);
}

function CurrencyField({ control }: { control: AccountControl }) {
	return (
		<FormField
			control={control}
			name="currency"
			render={({ field }) => (
				<FormItem className="space-y-1.5">
					<Label>Reporting currency</Label>
					<FormControl>
						<Select value={field.value} onValueChange={field.onChange}>
							<SelectTrigger className="w-full" aria-label="Reporting currency">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{SUPPORTED_CURRENCIES.map((code) => (
									<SelectItem key={code} value={code}>
										{currencySymbol(code)} {code}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</FormControl>
					<FormMessage className="text-xs text-warning" />
				</FormItem>
			)}
		/>
	);
}

const PROP_FIELDS = [
	["startingBalance", "Starting balance", "10000"],
	["overallLossLimit", "Overall loss limit", "1000"],
	["profitTarget", "Profit target", "800"],
] as const;

function PropLimitFields({ control }: { control: AccountControl }) {
	return (
		<>
			{PROP_FIELDS.map(([name, label, example]) => (
				<FormField
					key={name}
					control={control}
					name={name}
					render={({ field }) => (
						<FormItem className="space-y-1.5">
							<FormLabel>{label}</FormLabel>
							<FormControl>
								<Input
									inputMode="decimal"
									placeholder={`e.g. ${example}`}
									{...field}
								/>
							</FormControl>
							<FormMessage role="alert" className="text-xs text-warning" />
						</FormItem>
					)}
				/>
			))}
			<p className="text-xs text-muted-foreground">
				Home and Log trade then show what is left. The overall limit counts down
				from the starting balance and does not move up with your profit. Set the
				daily limit in Trading rules.
			</p>
		</>
	);
}

export function AccountFormFields({
	form,
	isLimitsOpen,
	onLimitsToggle,
}: {
	form: UseFormReturn<AccountFormValues>;
	isLimitsOpen: boolean;
	onLimitsToggle: (isOpen: boolean) => void;
}) {
	const { control } = form;
	return (
		<>
			<NameField control={control} />
			<DescriptionField control={control} />
			<KindField control={control} />
			<CurrencyField control={control} />
			<FoldedFields
				title="Prop challenge limits"
				hint="Optional"
				isOpen={isLimitsOpen}
				onToggle={onLimitsToggle}
			>
				<PropLimitFields control={control} />
			</FoldedFields>
		</>
	);
}
