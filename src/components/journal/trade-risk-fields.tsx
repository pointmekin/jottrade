import { ChevronRight } from "lucide-react";
import { type ReactNode, type Ref, useId } from "react";
import { useFormContext } from "react-hook-form";
import {
	FormControl,
	FormDescription,
	FormField,
	FormItem,
	FormLabel,
	FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { resolveInstrumentSpec } from "@/lib/instruments";
import { isEntryRateShown } from "@/lib/log-trade";
import type { TradeCaptureValues } from "@/lib/trade-capture";
import type { RiskInputs } from "@/lib/trade-risk-schema";
import { RiskAgainstAccount, RiskFigures } from "./risk-figures";
import { RuleCheckPreview } from "./rule-check-preview";

const FIELDS = [
	["initialStopPrice", "Initial stop price"],
	["entryQuoteToAccountRate", "Entry FX rate (account money per quote unit)"],
	["balanceAccount", "Balance used for risk %"],
] as const;
type RiskPatch = Partial<RiskInputs & { ruleNote: string; quantity: string }>;

interface RiskFieldsProps {
	values: TradeCaptureValues;
	currency: string;
	portfolioId?: number;
	onChange: (patch: RiskPatch) => void;
	/** Shows the stop next to `leading` and folds the rare inputs away. */
	isCompact?: boolean;
	leading?: ReactNode;
}

const RISK_NOTE = (
	<p className="text-xs text-muted-foreground">
		Stop-distance risk excludes costs. Entry FX is historical and separate from
		exit FX. Balance is optional; review it at the original entry time.
	</p>
);

export function RiskFields({
	values,
	currency,
	portfolioId,
	onChange,
	isCompact = false,
	leading,
}: RiskFieldsProps) {
	const isRateShown = isEntryRateShown(values, currency);
	const [stop, ...rare] = FIELDS.filter(
		([name]) => name !== "entryQuoteToAccountRate" || isRateShown,
	).map(([name, label]) => (
		<RiskInput
			key={name}
			name={name}
			label={label}
			value={values[name] ?? ""}
			onChange={(value) => onChange({ [name]: value })}
		/>
	));
	const quoteInput = <QuoteCurrencyField values={values} onChange={onChange} />;
	const summary = (
		<RiskSummary
			values={values}
			currency={currency}
			portfolioId={portfolioId}
			onChange={onChange}
		/>
	);
	if (!isCompact)
		return (
			<section className="space-y-3" aria-label="Original risk plan">
				{stop}
				{rare}
				{quoteInput}
				{summary}
				{RISK_NOTE}
			</section>
		);
	const hasRareValues = Boolean(
		values.entryQuoteToAccountRate || values.balanceAccount,
	);
	return (
		<section className="space-y-3" aria-label="Original risk plan">
			<div className="grid grid-cols-2 gap-3">
				{leading}
				{stop}
			</div>
			{quoteInput}
			{summary}
			<FoldedFields
				title={isRateShown ? "FX rate and balance" : "Balance"}
				isOpen={hasRareValues}
			>
				{rare}
				{RISK_NOTE}
			</FoldedFields>
		</section>
	);
}

export function QuoteCurrencyField({
	values,
	onChange,
}: {
	values: TradeCaptureValues;
	onChange: (patch: RiskPatch) => void;
}) {
	const isUnknown =
		Boolean(values.symbol.trim()) &&
		!resolveInstrumentSpec(values.symbol).quoteCurrency;
	if (!isUnknown && !values.confirmedUnitQuoteCurrency) return null;
	return (
		<RiskInput
			name="confirmedUnitQuoteCurrency"
			label="Confirm unit-based quantity: quote currency"
			value={values.confirmedUnitQuoteCurrency ?? ""}
			onChange={(value) =>
				onChange({ confirmedUnitQuoteCurrency: value.toUpperCase() })
			}
		/>
	);
}

/** The risk, the open trades and the rules of the account, from the same values. */
export function RiskSummary({
	values,
	currency,
	portfolioId,
	onChange,
	errorId,
	children,
}: Pick<RiskFieldsProps, "values" | "currency" | "portfolioId" | "onChange"> & {
	errorId?: string;
	children?: ReactNode;
}) {
	return (
		<>
			<RiskFigures values={values} currency={currency} errorId={errorId}>
				{portfolioId !== undefined && (
					<RiskAgainstAccount
						values={values}
						currency={currency}
						portfolioId={portfolioId}
						onSizeChange={(quantity) => onChange({ quantity })}
					/>
				)}
				{children}
			</RiskFigures>
			{portfolioId !== undefined && (
				<RuleCheckPreview
					values={values}
					portfolioId={portfolioId}
					onNoteChange={(ruleNote) => onChange({ ruleNote })}
				/>
			)}
		</>
	);
}

export function FoldedFields({
	title,
	hint,
	isOpen,
	onToggle,
	ref,
	children,
}: {
	title: string;
	hint?: string;
	isOpen: boolean;
	onToggle?: (isOpen: boolean) => void;
	ref?: Ref<HTMLDetailsElement>;
	children: ReactNode;
}) {
	return (
		<details
			ref={ref}
			className="group"
			open={isOpen}
			onToggle={(event) => onToggle?.(event.currentTarget.open)}
		>
			<summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-sm text-sm text-muted-foreground transition-colors hover:text-foreground [&::-webkit-details-marker]:hidden">
				<ChevronRight className="size-4 transition-transform duration-200 group-open:rotate-90 motion-reduce:transition-none" />
				<span className="font-medium">{title}</span>
				{hint && <span className="text-xs">{hint}</span>}
			</summary>
			<div className="mt-3 space-y-3">{children}</div>
		</details>
	);
}

type RiskFieldName = (typeof FIELDS)[number][0] | "confirmedUnitQuoteCurrency";

export function RiskInput({
	name,
	label,
	value,
	onChange,
	isInvalid,
	errorId,
}: {
	name: RiskFieldName;
	label: string;
	value: string;
	onChange: (value: string) => void;
	/** An error that depends on other fields. `errorId` names its sentence. */
	isInvalid?: boolean;
	errorId?: string;
}) {
	const form = useFormContext<TradeCaptureValues>();
	const id = useId();
	const isQuote = name === "confirmedUnitQuoteCurrency";
	const description = isQuote
		? "Entering a currency confirms this quantity is units, not broker lots. Leave blank if the contract is unknown."
		: undefined;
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
				<Input {...inputProps} id={id} />
				{description && (
					<p className="text-xs text-muted-foreground">{description}</p>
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
					{description && (
						<FormDescription className="text-xs">{description}</FormDescription>
					)}
					<FormMessage role="alert" />
				</FormItem>
			)}
		/>
	);
}
