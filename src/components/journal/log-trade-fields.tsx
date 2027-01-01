import { Calendar } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { FormField, FormItem, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Textarea } from "@/components/ui/textarea";
import { useAccountBalance } from "@/hooks/use-account-balance";
import { useMoney } from "@/hooks/use-money";
import { FIELD_CLASS } from "@/lib/field-class";
import {
	CLOSE_RULES,
	isEntryRateShown,
	isOnToday,
	stopSideError,
	unitOf,
} from "@/lib/log-trade";
import {
	TRADE_CONFIDENCE_LABEL,
	TRADE_SIDE_LABEL,
	type TradeConfidence,
} from "@/lib/trade";
import type { TradeCaptureValues } from "@/lib/trade-capture";
import { needsExternalRate } from "@/lib/trade-risk";
import type { AccountRecord } from "@/server/portfolioActions";
import { DeviceTimeHint } from "./device-time-hint";
import { LogTradeTags } from "./log-trade-tags";
import { RiskInput } from "./risk-input";
import { CaptureField, type CaptureForm } from "./trade-entry-fields";

const DECIMAL = { type: "text", inputMode: "decimal" } as const;

export function AccountField({
	accounts,
	account,
	onChange,
	className,
}: {
	accounts: AccountRecord[];
	account: AccountRecord | undefined;
	onChange: (account: AccountRecord) => void;
	className?: string;
}) {
	const { formatMoney } = useMoney();
	const id = useId();
	const balance = useAccountBalance(account?.id);
	return (
		<div className={className}>
			<div className="mb-2 flex justify-between gap-2 text-xs text-muted-foreground">
				<Label htmlFor={id}>Account</Label>
				{account && balance !== undefined && (
					<span className="truncate tabular-nums">
						{formatMoney(balance, account.currency)}
					</span>
				)}
			</div>
			<select
				id={id}
				value={account?.id ?? ""}
				onChange={(event) => {
					const next = accounts.find(
						(item) => item.id === Number(event.target.value),
					);
					if (next) onChange(next);
				}}
				className={`w-full ${FIELD_CLASS}`}
			>
				{!account && <option value="">Unavailable</option>}
				{accounts.map((item) => (
					<option key={item.id} value={item.id}>
						{`${item.name} (${item.currency})`}
					</option>
				))}
			</select>
		</div>
	);
}

/** A trade is mostly logged on its day, so only the time shows until another day is chosen. */
function OpenedField({
	form,
	portfolioId,
	value,
	isDayShown,
	onShowDay,
}: {
	form: CaptureForm;
	portfolioId: number | undefined;
	value: string;
	isDayShown: boolean;
	onShowDay: () => void;
}) {
	const id = useId();
	if (isDayShown)
		return (
			<div className="col-span-2 space-y-1.5">
				<CaptureField
					form={form}
					name="entryDate"
					label="Opened"
					type="datetime-local"
				/>
				<DeviceTimeHint portfolioId={portfolioId} />
			</div>
		);
	return (
		<FormField
			control={form.control}
			name="entryDate"
			rules={CLOSE_RULES.entryDate}
			render={({ field, fieldState }) => (
				<FormItem>
					<div className="flex items-center justify-between">
						<Label htmlFor={id}>Opened today at</Label>
						<Button
							type="button"
							variant="ghost"
							size="icon-sm"
							aria-label="Choose another day"
							className="-my-2 pointer-coarse:-my-3"
							onClick={onShowDay}
						>
							<Calendar strokeWidth={1.5} />
						</Button>
					</div>
					<Input
						id={id}
						type="time"
						className="dark:scheme-dark"
						name={field.name}
						ref={field.ref}
						onBlur={field.onBlur}
						value={value.slice(11, 16)}
						aria-invalid={fieldState.invalid}
						onChange={(event) =>
							field.onChange(`${value.slice(0, 10)}T${event.target.value}`)
						}
					/>
					<FormMessage />
					<DeviceTimeHint portfolioId={portfolioId} />
				</FormItem>
			)}
		/>
	);
}

export function LogTradeCore({
	form,
	values,
	accounts,
	account,
	onAccountChange,
	stopErrorId,
}: {
	form: CaptureForm;
	values: TradeCaptureValues;
	accounts: AccountRecord[];
	account: AccountRecord | undefined;
	onAccountChange: (account: AccountRecord) => void;
	stopErrorId: string;
}) {
	const [isDayShown, setIsDayShown] = useState(!isOnToday(values.entryDate));
	if (!isDayShown && !isOnToday(values.entryDate)) setIsDayShown(true);
	const [isDayChosen, setIsDayChosen] = useState(false);
	useEffect(() => {
		if (isDayChosen) form.setFocus("entryDate");
	}, [isDayChosen, form]);
	return (
		<div className="grid grid-cols-2 items-start gap-x-3 gap-y-2.5">
			<AccountField
				accounts={accounts}
				account={account}
				onChange={onAccountChange}
				className={isDayShown ? "col-span-2" : undefined}
			/>
			<OpenedField
				form={form}
				portfolioId={account?.id}
				value={values.entryDate}
				isDayShown={isDayShown}
				onShowDay={() => {
					setIsDayShown(true);
					setIsDayChosen(true);
				}}
			/>
			<CaptureField
				form={form}
				name="symbol"
				label="Symbol"
				type="text"
				autoCapitalize="characters"
				autoComplete="off"
				spellCheck={false}
			/>
			<div className="grid gap-2">
				<span aria-hidden className="text-xs text-muted-foreground">
					Side
				</span>
				<SegmentedControl
					label="Side"
					options={TRADE_SIDE_LABEL}
					value={values.side}
					onChange={(side) => form.setValue("side", side)}
				/>
			</div>
			<CaptureField form={form} name="entryPrice" label="Entry" {...DECIMAL} />
			<CaptureField
				form={form}
				name="quantity"
				label={`Size, ${unitOf(values)}`}
				{...DECIMAL}
			/>
			<RiskInput
				name="initialStopPrice"
				label="Stop"
				value={values.initialStopPrice ?? ""}
				onChange={(value) =>
					form.setValue("initialStopPrice", value, { shouldValidate: true })
				}
				isInvalid={stopSideError(values) !== null}
				errorId={stopErrorId}
			/>
			<CaptureField
				form={form}
				name="targetPrice"
				label="Target"
				{...DECIMAL}
			/>
		</div>
	);
}

export function LogTradeExit({
	form,
	values,
	currency,
}: {
	form: CaptureForm;
	values: TradeCaptureValues;
	currency: string;
}) {
	const isRateShown =
		Boolean(values.exitQuoteToAccountRate) ||
		needsExternalRate(
			values.symbol,
			values.confirmedUnitQuoteCurrency,
			currency,
		);
	return (
		<section
			aria-label="Closed trade"
			className="grid grid-cols-2 items-start gap-x-3 gap-y-2.5 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200"
		>
			<CaptureField form={form} name="exitPrice" label="Exit" {...DECIMAL} />
			<CaptureField
				form={form}
				name="fees"
				label={`Fees, ${currency}`}
				{...DECIMAL}
			/>
			<CaptureField
				form={form}
				name="exitDate"
				label="Closed"
				type="datetime-local"
				className="col-span-2"
			/>
			{isRateShown && (
				<div className="col-span-2 space-y-1.5">
					<CaptureField
						form={form}
						name="exitQuoteToAccountRate"
						label={`Exit FX rate (${currency} per quote unit)`}
						{...DECIMAL}
					/>
					<p className="text-xs text-muted-foreground">
						This rate needs the time you closed. The entry rate is never used
						for the exit.
					</p>
				</div>
			)}
		</section>
	);
}

export function LogTradeMore({
	form,
	values,
	currency,
	isClosed,
}: {
	form: CaptureForm;
	values: TradeCaptureValues;
	currency: string;
	isClosed: boolean;
}) {
	const id = useId();
	const setRisk =
		(name: "entryQuoteToAccountRate" | "balanceAccount") => (value: string) =>
			form.setValue(name, value, { shouldValidate: true });
	return (
		<>
			{isEntryRateShown(values, currency) && (
				<RiskInput
					name="entryQuoteToAccountRate"
					label={`Entry FX rate (${currency} per quote unit)`}
					value={values.entryQuoteToAccountRate ?? ""}
					onChange={setRisk("entryQuoteToAccountRate")}
				/>
			)}
			<RiskInput
				name="balanceAccount"
				label="Balance when you opened it"
				value={values.balanceAccount ?? ""}
				onChange={setRisk("balanceAccount")}
			/>
			{!isClosed && (
				<CaptureField
					form={form}
					name="fees"
					label={`Fees, ${currency}`}
					{...DECIMAL}
				/>
			)}
			<LogTradeTags form={form} />
			<div className="grid gap-2">
				<Label htmlFor={`${id}-confidence`}>Confidence</Label>
				<select
					id={`${id}-confidence`}
					value={values.confidence ?? ""}
					onChange={(event) =>
						form.setValue(
							"confidence",
							(event.target.value as TradeConfidence) || null,
						)
					}
					className={`w-full ${FIELD_CLASS}`}
				>
					<option value="">Not set</option>
					{Object.entries(TRADE_CONFIDENCE_LABEL).map(([value, label]) => (
						<option key={value} value={value}>
							{label}
						</option>
					))}
				</select>
			</div>
			<div className="grid gap-2">
				<Label htmlFor={`${id}-note`}>Note</Label>
				<Textarea
					{...form.register("notes")}
					id={`${id}-note`}
					placeholder="Why this trade?"
				/>
			</div>
			<p className="text-xs text-muted-foreground">
				Risk is the distance to your stop, without costs.
			</p>
		</>
	);
}
