import { zodResolver } from "@hookform/resolvers/zod";
import { type ComponentProps, useEffect, useMemo } from "react";
import {
	useForm,
	useFormContext,
	useFormState,
	useWatch,
} from "react-hook-form";
import {
	AmountField,
	OverallLimitFields,
} from "@/components/account/prop-limit-fields";
import { MaskedInput } from "@/components/masked-input";
import { Button } from "@/components/ui/button";
import {
	Form,
	FormControl,
	FormField,
	FormItem,
	FormLabel,
	FormMessage,
} from "@/components/ui/form";
import { useAccounts } from "@/hooks/use-accounts";
import { useSavedRules } from "@/hooks/use-challenge";
import {
	type ChallengeForm,
	challengeFormOf,
	challengeFormSchema,
	EMPTY_CHALLENGE,
} from "@/lib/challenge-form";
import { FIELD_CLASS } from "@/lib/field-class";
import { hasPropLimits } from "@/lib/prop-limits";
import { DailyLossUnit } from "@/lib/risk-rules";
import { accountClock, deviceClock } from "@/lib/trading-day";
import type { AccountRecord } from "@/server/portfolioActions";

function TextField({
	name,
	label,
	hint,
	isAmount = false,
	...input
}: Pick<ComponentProps<"input">, "type" | "inputMode" | "placeholder"> & {
	name: "from" | "to" | "dailyLoss" | "minDays";
	label: string;
	hint?: string;
	isAmount?: boolean;
}) {
	const { control } = useFormContext<ChallengeForm>();
	return (
		<FormField
			control={control}
			name={name}
			render={({ field }) => (
				<FormItem className="space-y-1.5">
					<FormLabel>{label}</FormLabel>
					<FormControl>
						<MaskedInput isAmount={isAmount} {...input} {...field} />
					</FormControl>
					<FormMessage role="alert" className="text-xs text-warning" />
					{hint && <p className="text-xs text-muted-foreground">{hint}</p>}
				</FormItem>
			)}
		/>
	);
}

function DailyUnitField({ currency }: { currency: string }) {
	const { control } = useFormContext<ChallengeForm>();
	return (
		<FormField
			control={control}
			name="dailyLossUnit"
			render={({ field }) => (
				<FormItem className="space-y-1.5">
					<FormLabel>Daily loss unit</FormLabel>
					<FormControl>
						<select {...field} className={`w-full ${FIELD_CLASS}`}>
							<option value={DailyLossUnit.Amount}>Amount ({currency})</option>
							<option value={DailyLossUnit.BalancePercent}>
								% of day-start balance
							</option>
						</select>
					</FormControl>
				</FormItem>
			)}
		/>
	);
}

/** The limits of the account, or of the first prop account in the same currency. */
function useSavedLimits(account: AccountRecord) {
	const { accountsInUse } = useAccounts();
	const source = [account, ...accountsInUse].find(
		(item) => hasPropLimits(item) && item.currency === account.currency,
	);
	const rules = useSavedRules(source?.id);
	const saved = useMemo(
		() => (source ? challengeFormOf(source, rules) : EMPTY_CHALLENGE),
		[source, rules],
	);
	return { source, saved };
}

function Limits({
	account,
	currency,
}: {
	account: AccountRecord;
	currency: string;
}) {
	const { control } = useFormContext<ChallengeForm>();
	const dailyLossUnit = useWatch({ control, name: "dailyLossUnit" });
	const clock = accountClock({
		timezone: account.reviewTimezone ?? deviceClock().timeZone,
		dayEndsAt: account.dayEndsAt,
	});
	return (
		<div className="grid items-start gap-x-6 gap-y-4 sm:grid-cols-2">
			<AmountField
				name="startingBalance"
				label="Starting balance"
				example="10000"
				isOnPage
			/>
			<AmountField
				name="profitTarget"
				label="Profit target"
				example="800"
				isOnPage
			/>
			<TextField
				name="dailyLoss"
				label="Daily loss limit"
				inputMode="decimal"
				placeholder="None"
				isAmount={dailyLossUnit === DailyLossUnit.Amount}
			/>
			<DailyUnitField currency={currency} />
			<div className="space-y-4">
				<AmountField
					name="overallLossLimit"
					label="Overall loss limit"
					example="1000"
					isOnPage
				/>
				<TextField
					name="minDays"
					label="Fewest trading days"
					inputMode="numeric"
					placeholder="None"
				/>
			</div>
			<div className="space-y-4">
				<OverallLimitFields clock={clock} isOnPage />
			</div>
		</div>
	);
}

export function ChallengeFields({
	account,
	limits,
	onTry,
}: {
	account: AccountRecord;
	/** What the address holds: the limits of the answer on the page. */
	limits: ChallengeForm | undefined;
	onTry: (limits: ChallengeForm) => void;
}) {
	const { source, saved } = useSavedLimits(account);
	const form = useForm<ChallengeForm>({
		resolver: zodResolver(challengeFormSchema),
		defaultValues: limits ?? saved,
	});

	const { dirtyFields } = useFormState({ control: form.control });
	const hasTyped = Object.entries(dirtyFields).some(
		([name, isDirty]) => isDirty && name !== "from" && name !== "to",
	);

	// Back and a link change the address.
	useEffect(() => {
		if (limits) form.reset(limits);
	}, [limits, form]);

	// The saved limits belong together: a typed 50 and a saved "%" are another limit. So they fill all fields, or none.
	useEffect(() => {
		if (limits || hasTyped) return;
		const { from, to } = form.getValues();
		form.reset({ ...saved, from, to });
	}, [limits, hasTyped, saved, form]);

	return (
		<Form {...form}>
			<form onSubmit={form.handleSubmit(onTry)} className="space-y-6">
				<fieldset className="space-y-3">
					<legend className="text-xl font-medium">Days to use</legend>
					<div className="grid max-w-md grid-cols-2 gap-4">
						<TextField name="from" label="From" type="date" />
						<TextField name="to" label="To" type="date" />
					</div>
					<p className="text-xs text-muted-foreground">
						Leave them empty to use all your trading days. Today counts
						tomorrow, when it is over.
					</p>
				</fieldset>
				<fieldset className="space-y-3">
					<legend className="text-xl font-medium">Limits to try</legend>
					{source && !limits && !hasTyped && (
						<p className="text-sm text-muted-foreground">
							Filled in from the limits of {source.name}. Change them as you
							like.
						</p>
					)}
					<Limits account={account} currency={account.currency ?? ""} />
				</fieldset>
				<Button type="submit">Try these limits</Button>
			</form>
		</Form>
	);
}
