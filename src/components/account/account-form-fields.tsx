import { type Control, type UseFormReturn, useWatch } from "react-hook-form";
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
import { Textarea } from "@/components/ui/textarea";
import { ACCOUNT_KIND_LABELS, AccountKind } from "@/lib/account";
import { FIELD_CLASS } from "@/lib/field-class";
import { BreakevenUnit } from "@/lib/trade-outcome";
import { cn } from "@/lib/utils";
import type { AccountRecord } from "@/server/portfolioActions";
import type { AccountFormValues } from "./account-form-schema";
import { CurrencySelect } from "./currency-select";
import { FixedCurrency } from "./fixed-currency";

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
					<Label>Account currency</Label>
					<FormControl>
						<CurrencySelect
							label="Account currency"
							value={field.value}
							onChange={field.onChange}
						/>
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

function BreakevenFields({ control }: { control: AccountControl }) {
	const [currency, unit] = useWatch({
		control,
		name: ["currency", "breakevenUnit"],
	});
	return (
		<FormField
			control={control}
			name="breakevenWithin"
			render={({ field }) => (
				<FormItem className="space-y-1.5">
					<FormLabel>
						Count as breakeven when the result before fees is within
					</FormLabel>
					<div className="flex gap-2">
						<FormControl>
							<Input inputMode="decimal" placeholder="Off" {...field} />
						</FormControl>
						<FormField
							control={control}
							name="breakevenUnit"
							render={({ field: unitField }) => (
								<select
									{...unitField}
									aria-label="Unit of the breakeven range"
									className={FIELD_CLASS}
								>
									<option value={BreakevenUnit.Amount}>{currency}</option>
									<option value={BreakevenUnit.R}>R</option>
								</select>
							)}
						/>
					</div>
					<FormMessage role="alert" className="text-xs text-warning" />
					<p className="text-xs text-muted-foreground">
						Net P&L, the average trade and the profit factor still count each
						fee.
						{unit === BreakevenUnit.R &&
							" A trade without a known risk counts by its net P&L."}
					</p>
				</FormItem>
			)}
		/>
	);
}

export function AccountFormFields({
	form,
	fixedAccount,
	isLimitsOpen,
	onLimitsToggle,
	isBreakevenOpen,
	onBreakevenToggle,
}: {
	form: UseFormReturn<AccountFormValues>;
	/** The account whose currency cannot change in this form. */
	fixedAccount?: AccountRecord;
	isLimitsOpen: boolean;
	onLimitsToggle: (isOpen: boolean) => void;
	isBreakevenOpen: boolean;
	onBreakevenToggle: (isOpen: boolean) => void;
}) {
	const { control } = form;
	return (
		<>
			<NameField control={control} />
			<DescriptionField control={control} />
			<KindField control={control} />
			{fixedAccount ? (
				<FixedCurrency account={fixedAccount} />
			) : (
				<CurrencyField control={control} />
			)}
			<FoldedFields
				title="Prop challenge limits"
				hint="Optional"
				isOpen={isLimitsOpen}
				onToggle={onLimitsToggle}
			>
				<PropLimitFields control={control} />
			</FoldedFields>
			<FoldedFields
				title="Breakeven trades"
				hint="Optional"
				isOpen={isBreakevenOpen}
				onToggle={onBreakevenToggle}
			>
				<BreakevenFields control={control} />
			</FoldedFields>
		</>
	);
}
