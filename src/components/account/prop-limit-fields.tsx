import { type Control, type FieldPath, useWatch } from "react-hook-form";
import {
	FormControl,
	FormField,
	FormItem,
	FormLabel,
	FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { FIELD_CLASS } from "@/lib/field-class";
import { OverallLimitKind, OverallLimitStop } from "@/lib/overall-limit";
import { TRAILING_NOTE } from "@/lib/prop-limits";
import { type DayClock, dayEndsText } from "@/lib/trading-day";
import { cn } from "@/lib/utils";
import type { AccountFormValues } from "./account-form-schema";

type Props = { control: Control<AccountFormValues> };

const KIND_TEXT: Record<OverallLimitKind, string> = {
	[OverallLimitKind.Fixed]: "Fixed",
	[OverallLimitKind.Trailing]: "Moves up at the end of each day",
};

const STOP_TEXT: Record<OverallLimitStop, string> = {
	[OverallLimitStop.Start]: "At the starting balance",
	[OverallLimitStop.Balance]: "At another balance",
	[OverallLimitStop.Never]: "Never",
};

function AmountField({
	control,
	name,
	label,
	example,
}: Props & {
	name: FieldPath<AccountFormValues>;
	label: string;
	example: string;
}) {
	return (
		<FormField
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
	);
}

function ChoiceField({
	control,
	name,
	label,
	options,
	hasNoAnswer = false,
}: Props & {
	name: "overallLimitKind" | "overallLimitStop";
	label: string;
	options: Record<string, string>;
	/** No option is a safe guess, so the trader must choose. */
	hasNoAnswer?: boolean;
}) {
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
function OverallLimitFields({ control, clock }: Props & { clock: DayClock }) {
	const [kind, stop] = useWatch({
		control,
		name: ["overallLimitKind", "overallLimitStop"],
	});
	const isTrailing = kind === OverallLimitKind.Trailing;
	return (
		<>
			<ChoiceField
				control={control}
				name="overallLimitKind"
				label="The overall limit"
				options={KIND_TEXT}
			/>
			{isTrailing && (
				<ChoiceField
					control={control}
					name="overallLimitStop"
					label="Where it stops moving"
					options={STOP_TEXT}
					hasNoAnswer
				/>
			)}
			{isTrailing && stop === OverallLimitStop.Balance && (
				<AmountField
					control={control}
					name="overallLimitStopBalance"
					label="Balance where it stops"
					example="10100"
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

export function PropLimitFields({
	control,
	clock,
}: Props & { clock: DayClock }) {
	const lossLimit = useWatch({ control, name: "overallLossLimit" });
	return (
		<>
			<AmountField
				control={control}
				name="startingBalance"
				label="Starting balance"
				example="10000"
			/>
			<AmountField
				control={control}
				name="overallLossLimit"
				label="Overall loss limit"
				example="1000"
			/>
			{lossLimit.trim() && (
				<OverallLimitFields control={control} clock={clock} />
			)}
			<AmountField
				control={control}
				name="profitTarget"
				label="Profit target"
				example="800"
			/>
			<p className="text-xs text-muted-foreground">
				Home and Log trade then show what is left. Set the daily limit in
				Trading rules.
			</p>
		</>
	);
}
