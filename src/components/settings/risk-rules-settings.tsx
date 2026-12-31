import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
	type ReactNode,
	useId,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { AccountRequired } from "@/components/account/account-required";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useMoney } from "@/hooks/use-money";
import { authClient } from "@/lib/auth-client";
import { HIDDEN_AMOUNT } from "@/lib/currency";
import { FIELD_CLASS } from "@/lib/field-class";
import { invalidateRiskRuleQueries, QueryKey } from "@/lib/query-keys";
import {
	DailyLossUnit,
	hasRiskRules,
	type RiskRulesInput,
	RULES_DISCLAIMER,
} from "@/lib/risk-rules";
import {
	EMPTY_FORM,
	type RulesForm,
	toForm,
	toInput,
	withSuggestion,
} from "@/lib/risk-rules-form";
import {
	hasSuggestion,
	type RuleSuggestion,
	stricterThanSaved,
} from "@/lib/rule-suggestion";
import { accountClock, dayEndText, isSameClock } from "@/lib/trading-day";
import type { AccountRecord } from "@/server/portfolioActions";
import {
	clearRiskRules,
	getRiskRules,
	type RiskRulesState,
	saveRiskRules,
} from "@/server/riskRuleActions";
import { SettingsSection } from "./settings-section";

type SetText = (
	key: Exclude<keyof RulesForm, "requireStop">,
) => (value: string) => void;

const formatSince = (date: Date, timeZone: string) =>
	new Intl.DateTimeFormat("en-GB", {
		dateStyle: "medium",
		timeStyle: "short",
		timeZone,
	}).format(new Date(date));

export function RiskRulesSettings({
	suggestion = {},
}: {
	/** Values from Insights. They fill the form, and only the trader saves them. */
	suggestion?: RuleSuggestion;
}) {
	return (
		<SettingsSection title="Trading rules">
			<AccountRequired reason="Trading rules belong to one account.">
				{(account) => (
					<AccountRules account={account} suggestion={suggestion} />
				)}
			</AccountRequired>
		</SettingsSection>
	);
}

function AccountRules({
	account,
	suggestion,
}: {
	account: AccountRecord;
	suggestion: RuleSuggestion;
}) {
	const { data: session } = authClient.useSession();
	const portfolioId = account.id;
	const rules = useQuery({
		queryKey: [QueryKey.RiskRules, session?.user.id, portfolioId],
		queryFn: () => getRiskRules({ data: { portfolioId } }),
		enabled: !!session?.user.id,
	});
	return (
		<>
			<p className="text-muted-foreground">
				Limits for {account.name}. Each one is optional.
			</p>
			<RulesBody
				state={rules.data}
				isError={rules.isError}
				onRetry={() => rules.refetch()}
				portfolioId={account.id}
				currency={account.currency}
				suggestion={suggestion}
			/>
			<p role="note" className="text-xs text-muted-foreground">
				{RULES_DISCLAIMER}
			</p>
		</>
	);
}

function RulesBody({
	state,
	isError,
	onRetry,
	portfolioId,
	currency,
	suggestion,
}: {
	state: RiskRulesState | undefined;
	isError: boolean;
	onRetry: () => void;
	portfolioId: number;
	currency: string | null;
	suggestion: RuleSuggestion;
}) {
	if (isError)
		return (
			<p role="alert" className="text-sm">
				Rules could not be loaded.{" "}
				<Button variant="outline" size="sm" onClick={onRetry}>
					Retry
				</Button>
			</p>
		);
	if (!state)
		return <p className="text-sm text-muted-foreground">Loading rules...</p>;
	if (!state.reviewTimezone)
		return (
			<p className="text-sm">
				Rules need a timezone to know when a day ends.{" "}
				<Link to="/settings/reviews" className="underline">
					Choose your review timezone
				</Link>{" "}
				first.
			</p>
		);
	return (
		<RulesEditor
			key={portfolioId}
			state={state}
			reviewTimezone={state.reviewTimezone}
			portfolioId={portfolioId}
			currency={currency ?? ""}
			suggestion={suggestion}
		/>
	);
}

function RulesEditor({
	state: { current, dayEndsAt },
	reviewTimezone,
	portfolioId,
	currency,
	suggestion,
}: {
	state: RiskRulesState;
	reviewTimezone: string;
	portfolioId: number;
	currency: string;
	suggestion: RuleSuggestion;
}) {
	const navigate = useNavigate();
	const [stricter] = useState(() =>
		stricterThanSaved(suggestion, current?.rules),
	);
	const [form, setForm] = useState(() =>
		withSuggestion(toForm(current?.rules), stricter),
	);
	const [invalid, setInvalid] = useState<string>();
	const [result, setResult] = useState<string>();
	const queryClient = useQueryClient();
	const patch = (changes: Partial<RulesForm>) => {
		setForm((previous) => ({ ...previous, ...changes }));
		setResult(undefined);
	};
	const set: SetText = (key) => (value) => patch({ [key]: value });
	const mutation = useMutation({
		mutationFn: (rules: RiskRulesInput | null) =>
			rules
				? saveRiskRules({ data: { portfolioId, rules } })
				: clearRiskRules({ data: { portfolioId } }),
		onSuccess: ({ saved }, rules) => {
			if (!rules) setForm(EMPTY_FORM);
			if (!saved) setResult("No change. Nothing was saved.");
			else setResult(rules ? "Rules saved." : "Rules cleared.");
			if (hasSuggestion(suggestion))
				navigate({ to: "/settings/rules", search: {}, replace: true });
			return invalidateRiskRuleQueries(queryClient);
		},
	});
	const save = () => {
		const parsed = toInput(form);
		setInvalid(parsed.success ? undefined : parsed.error.issues[0].message);
		if (parsed.success) mutation.mutate(parsed.data);
	};
	const error = invalid ?? (mutation.isError ? mutation.error.message : null);

	return (
		<form
			className="space-y-4"
			onSubmit={(event) => {
				event.preventDefault();
				save();
			}}
		>
			{hasSuggestion(suggestion) && (
				<p className="text-sm">
					{hasSuggestion(stricter)
						? "Filled in from your Insights. Change it as you like. Nothing is saved until you press Save rules."
						: "This rule is already set. Your saved limit is as strict or stricter."}
				</p>
			)}
			{current &&
				!isSameClock(
					accountClock(current),
					accountClock({ timezone: reviewTimezone, dayEndsAt }),
				) && (
					<p className="text-sm">
						Rules use days that end at {dayEndText(current.dayEndsAt)}{" "}
						{current.timezone}. Your day now ends at {dayEndText(dayEndsAt)}{" "}
						{reviewTimezone}. Save the rules to use it.
					</p>
				)}
			<div className="grid gap-4 sm:grid-cols-2">
				<RuleGroup title="Risk per trade">
					<NumberField
						label={`Max risk per trade (${currency})`}
						value={form.tradeRiskAmount}
						isAmount
						onChange={set("tradeRiskAmount")}
					/>
					<NumberField
						label="Max risk per trade (% of balance at entry)"
						value={form.tradeRiskPercent}
						onChange={set("tradeRiskPercent")}
					/>
					<Label className="min-h-9 text-sm text-foreground pointer-coarse:min-h-11">
						<Checkbox
							checked={form.requireStop}
							onCheckedChange={(checked) =>
								patch({ requireStop: checked === true })
							}
						/>
						Every trade needs a stop
					</Label>
				</RuleGroup>
				<DailyLossGroup form={form} currency={currency} set={set} />
				<RuleGroup title="Trades per day">
					<NumberField
						label="Max trades per day"
						value={form.tradesPerDay}
						onChange={set("tradesPerDay")}
						integer
					/>
				</RuleGroup>
				<RuleGroup title="Cooldown">
					<NumberField
						label="Losing trades in a row"
						value={form.cooldownAfterLosses}
						onChange={set("cooldownAfterLosses")}
						integer
					/>
					<NumberField
						label="Wait (minutes)"
						value={form.cooldownMinutes}
						onChange={set("cooldownMinutes")}
						integer
					/>
				</RuleGroup>
			</div>
			{current && (
				<p className="text-xs text-muted-foreground">
					Version {current.version} · since{" "}
					{formatSince(current.effectiveFrom, current.timezone)} · days end at{" "}
					{dayEndText(current.dayEndsAt)} {current.timezone}
				</p>
			)}
			<div className="flex flex-wrap items-center gap-2">
				<Button type="submit" disabled={mutation.isPending}>
					{mutation.isPending ? "Saving..." : "Save rules"}
				</Button>
				{current && hasRiskRules(current.rules) && (
					<Button
						type="button"
						variant="outline"
						disabled={mutation.isPending}
						onClick={() => mutation.mutate(null)}
					>
						Clear rules
					</Button>
				)}
				<output className="text-sm text-muted-foreground">{result}</output>
			</div>
			{error && (
				<p role="alert" className="text-sm text-warning">
					{error}
				</p>
			)}
		</form>
	);
}

function DailyLossGroup({
	form,
	currency,
	set,
}: {
	form: RulesForm;
	currency: string;
	set: SetText;
}) {
	const unitId = useId();
	return (
		<RuleGroup title="Daily loss">
			<NumberField
				label="Daily loss limit"
				value={form.dailyLossValue}
				isAmount={form.dailyLossUnit === DailyLossUnit.Amount}
				onChange={set("dailyLossValue")}
			/>
			<label className="block text-xs text-muted-foreground" htmlFor={unitId}>
				Daily loss unit
			</label>
			<select
				id={unitId}
				className={`w-full ${FIELD_CLASS}`}
				value={form.dailyLossUnit}
				onChange={(event) => set("dailyLossUnit")(event.target.value)}
			>
				<option value={DailyLossUnit.Amount}>Amount ({currency})</option>
				<option value={DailyLossUnit.BalancePercent}>
					% of day-start balance
				</option>
			</select>
			{form.dailyLossUnit === DailyLossUnit.BalancePercent && (
				<p className="text-xs text-muted-foreground">
					The day-start balance is deposits, withdrawals, adjustments and
					realized P&L before the day starts. When it is not known, the check
					shows Unknown.
				</p>
			)}
		</RuleGroup>
	);
}

function RuleGroup({
	title,
	children,
}: {
	title: string;
	children: ReactNode;
}) {
	return (
		<fieldset className="space-y-2 pt-3">
			<legend className="text-base font-medium">{title}</legend>
			{children}
		</fieldset>
	);
}

function NumberField({
	label,
	value,
	onChange,
	integer = false,
	isAmount = false,
}: {
	label: string;
	value: string;
	onChange: (value: string) => void;
	integer?: boolean;
	isAmount?: boolean;
}) {
	const id = useId();
	const { isHidden } = useMoney();
	const [isFocused, setIsFocused] = useState(false);
	// This form is always open, so a saved limit shows only while the trader edits it.
	const canMask = isAmount && isHidden;
	const isMasked = canMask && !isFocused && value !== "";
	const inputRef = useRef<HTMLInputElement>(null);
	useLayoutEffect(() => {
		// The limit replaces the dots and drops the selection of a Tab press. Typing would then add to the limit.
		if (canMask && isFocused) inputRef.current?.select();
	}, [canMask, isFocused]);
	return (
		<div className="space-y-1">
			<label className="block text-xs text-muted-foreground" htmlFor={id}>
				{label}
			</label>
			<Input
				id={id}
				ref={inputRef}
				inputMode={integer ? "numeric" : "decimal"}
				value={isMasked ? HIDDEN_AMOUNT : value}
				onFocus={() => setIsFocused(true)}
				onBlur={() => setIsFocused(false)}
				onChange={(event) => onChange(event.target.value)}
			/>
		</div>
	);
}
