import { useFormContext, useWatch } from "react-hook-form";
import { MaskedInput } from "@/components/masked-input";
import {
	FormControl,
	FormField,
	FormItem,
	FormLabel,
	FormMessage,
} from "@/components/ui/form";
import { FIELD_CLASS } from "@/lib/field-class";
import { OverallLimitKind, OverallLimitStop } from "@/lib/overall-limit";
import { TRAILING_NOTE } from "@/lib/prop-limits";
import { type DayClock, dayEndsText } from "@/lib/trading-day";
import { cn } from "@/lib/utils";
import type { AccountFormValues } from "./account-form-schema";

/** The form of an account has these fields, and the test of a prop challenge has them too. */
type LimitValues = Pick<
	AccountFormValues,
	| "startingBalance"
	| "overallLossLimit"
	| "profitTarget"
	| "overallLimitKind"
	| "overallLimitStop"
	| "overallLimitStopBalance"
>;

/** A form on a page is always open, so there a hidden amount shows only while the trader edits it. */
type FormPlace = { isOnPage?: boolean };

const KIND_TEXT: Record<OverallLimitKind, string> = {
	[OverallLimitKind.Fixed]: "Fixed",
	[OverallLimitKind.Trailing]: "Moves up at the end of each day",
};

const STOP_TEXT: Record<OverallLimitStop, string> = {
	[OverallLimitStop.Start]: "At the starting balance",
	[OverallLimitStop.Balance]: "At another balance",
	[OverallLimitStop.Never]: "Never",
};

export function AmountField({
	name,
	label,
	example,
	isOnPage = false,
}: FormPlace & {
	name: Exclude<keyof LimitValues, "overallLimitKind" | "overallLimitStop">;
	label: string;
	example: string;
}) {
	const { control } = useFormContext<LimitValues>();
	return (
		<FormField
			control={control}
			name={name}
			render={({ field }) => (
				<FormItem className="space-y-1.5">
					<FormLabel>{label}</FormLabel>
					<FormControl>
						<MaskedInput
							isAmount={isOnPage}
							inputMode="decimal"
							placeholder={`e.g. ${example}`}
							{...field}
						/>
					</FormControl>
					<FormMessage role="alert" className="text-xs text-warning" />
				</FormItem>
			)}
		/>
	);
}

function ChoiceField({
	name,
	label,
	options,
	hasNoAnswer = false,
}: {
	name: "overallLimitKind" | "overallLimitStop";
	label: string;
	options: Record<string, string>;
	/** No option is a safe guess, so the trader must choose. */
	hasNoAnswer?: boolean;
}) {
	const { control } = useFormContext<LimitValues>();
	return (
		<FormField
			control={control}
			name={name}
			render={({ field }) => (
				<FormItem className="space-y-1.5">
					<FormLabel>{label}</FormLabel>
					<FormControl>
						<select {...field} className={cn("w-full", FIELD_CLASS)}>
							{hasNoAnswer && (
								<option value="" disabled>
									Choose
								</option>
							)}
							{Object.entries(options).map(([value, text]) => (
								<option key={value} value={value}>
									{text}
								</option>
							))}
						</select>
					</FormControl>
					<FormMessage role="alert" className="text-xs text-warning" />
				</FormItem>
			)}
		/>
	);
}

/** Fixed or moving, and where it stops. Only for an account with an overall limit. */
export function OverallLimitFields({
	clock,
	isOnPage,
}: FormPlace & { clock: DayClock }) {
	const { control } = useFormContext<LimitValues>();
	const [kind, stop] = useWatch({
		control,
		name: ["overallLimitKind", "overallLimitStop"],
	});
	const isTrailing = kind === OverallLimitKind.Trailing;
	return (
		<>
			<ChoiceField
				name="overallLimitKind"
				label="The overall limit"
				options={KIND_TEXT}
			/>
			{isTrailing && (
				<ChoiceField
					name="overallLimitStop"
					label="Where it stops moving"
					options={STOP_TEXT}
					hasNoAnswer
				/>
			)}
			{isTrailing && stop === OverallLimitStop.Balance && (
				<AmountField
					name="overallLimitStopBalance"
					label="Balance where it stops"
					example="10100"
					isOnPage={isOnPage}
				/>
			)}
			<p className="text-xs text-muted-foreground">
				{isTrailing
					? `The lowest balance allowed is your highest balance at the end of a day, minus the limit. A profit of today moves it tomorrow. Your day ends ${dayEndsText([clock])}. ${TRAILING_NOTE}`
					: "It counts down from the starting balance and does not move up with your profit."}
			</p>
		</>
	);
}

export function PropLimitFields({ clock }: { clock: DayClock }) {
	const { control } = useFormContext<LimitValues>();
	const lossLimit = useWatch({ control, name: "overallLossLimit" });
	return (
		<>
			<AmountField
				name="startingBalance"
				label="Starting balance"
				example="10000"
			/>
			<AmountField
				name="overallLossLimit"
				label="Overall loss limit"
				example="1000"
			/>
			{lossLimit.trim() && <OverallLimitFields clock={clock} />}
			<AmountField name="profitTarget" label="Profit target" example="800" />
			<p className="text-xs text-muted-foreground">
				Home and Log trade then show what is left. Set the daily limit in
				Trading rules.
			</p>
		</>
	);
}
