import { useId, useState } from "react";
import { toast } from "sonner";
import { FoldedFields } from "@/components/folded-fields";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useSavedSymbols, useSaveSymbol } from "@/hooks/use-saved-symbols";
import {
	ContractSource,
	type ContractValues,
	contractSource,
	describeContract,
	isKnownSymbol,
	MARKET_LABEL,
	marketValue,
	type SavedSymbol,
	SIZE_UNIT_LABEL,
	sizeUnitValue,
	symbolKey,
	tickHint,
	toSavedSymbol,
} from "@/lib/contract";
import { FIELD_CLASS } from "@/lib/field-class";
import { findFuture } from "@/lib/futures";
import { InstrumentKind, type QuantityUnit } from "@/lib/instruments";
import type { TradeCaptureValues } from "@/lib/trade-capture";
import {
	type Market,
	riskInputSchema,
	SIZE_UNIT_OF,
} from "@/lib/trade-risk-schema";
import { RiskInput } from "./risk-input";

type ContractErrors = Partial<
	Record<"pointValue" | "tickSize" | "confirmedUnitQuoteCurrency", string>
>;

function ContractSelect<T extends string>({
	label,
	options,
	value,
	onChange,
}: {
	label: string;
	options: Record<T, string>;
	value: T;
	onChange: (value: T) => void;
}) {
	const id = useId();
	return (
		<div className="grid gap-2">
			<Label htmlFor={id}>{label}</Label>
			<select
				id={id}
				value={value}
				onChange={(event) => onChange(event.target.value as T)}
				className={`w-full ${FIELD_CLASS}`}
			>
				{Object.entries<string>(options).map(([option, text]) => (
					<option key={option} value={option}>
						{text}
					</option>
				))}
			</select>
		</div>
	);
}

/** The five facts of a contract. A trade form and Settings both use them. */
export function ContractInputs({
	values,
	onChange,
	errors = {},
}: {
	values: ContractValues;
	onChange: (patch: ContractValues) => void;
	errors?: ContractErrors;
}) {
	return (
		<div className="grid grid-cols-2 items-start gap-x-3 gap-y-2.5">
			<ContractSelect<Market>
				label="Market"
				options={MARKET_LABEL}
				value={marketValue(values)}
				onChange={(market) =>
					onChange({ market, sizeUnit: SIZE_UNIT_OF[market] })
				}
			/>
			<ContractSelect<QuantityUnit>
				label="Size in"
				options={SIZE_UNIT_LABEL}
				value={sizeUnitValue(values)}
				onChange={(sizeUnit) => onChange({ sizeUnit })}
			/>
			<RiskInput
				name="pointValue"
				label="Value of one point"
				value={values.pointValue ?? ""}
				onChange={(pointValue) => onChange({ pointValue })}
				error={errors.pointValue}
			/>
			<QuoteCurrencyInput
				values={values}
				onChange={onChange}
				error={errors.confirmedUnitQuoteCurrency}
			/>
			<RiskInput
				name="tickSize"
				label="Smallest price step"
				value={values.tickSize ?? ""}
				onChange={(tickSize) => onChange({ tickSize })}
				error={errors.tickSize}
			/>
		</div>
	);
}

function QuoteCurrencyInput({
	values,
	onChange,
	error,
}: {
	values: ContractValues;
	onChange: (patch: ContractValues) => void;
	error?: string;
}) {
	return (
		<RiskInput
			name="confirmedUnitQuoteCurrency"
			label="Quote currency"
			value={values.confirmedUnitQuoteCurrency ?? ""}
			onChange={(value) =>
				onChange({ confirmedUnitQuoteCurrency: value.toUpperCase() })
			}
			error={error}
		/>
	);
}

function contractHint({ symbol, ...values }: TradeCaptureValues) {
	const unit = sizeUnitValue(values).toLowerCase().slice(0, -1);
	const meaning = `One point is a price move of 1. Its value is for one ${unit}, and blank is 1. Leave the currency blank if you do not know the contract.`;
	const future = findFuture(symbol);
	if (!future || values.market === InstrumentKind.Future) return meaning;
	const value = Number(future.pointValue).toLocaleString("en-US");
	return `One ${future.root} futures contract gains $${value} when the price moves by 1. ${meaning}`;
}

const SOURCE_TEXT: Record<ContractSource, string> = {
	[ContractSource.Saved]: "Your saved symbol",
	[ContractSource.BuiltIn]: "From the built-in list",
	[ContractSource.Trade]: "Only for this trade",
	[ContractSource.None]: "JotTrade does not know this symbol",
};

const isContractValid = (values: ContractValues) =>
	riskInputSchema
		.pick({
			pointValue: true,
			tickSize: true,
			confirmedUnitQuoteCurrency: true,
		})
		.safeParse(values).success;

/** The facts that JotTrade cannot know from the symbol alone. */
export function ContractFields({
	values,
	onChange,
}: {
	values: TradeCaptureValues;
	onChange: (patch: ContractValues) => void;
}) {
	const isKnown = isKnownSymbol(values.symbol);
	if (!isKnown && values.symbol.trim())
		return <UnknownContract values={values} onChange={onChange} />;
	// A currency that was typed before the symbol must stay in view to correct or clear it.
	if (!values.confirmedUnitQuoteCurrency) return null;
	return <QuoteCurrencyInput values={values} onChange={onChange} />;
}

function UnknownContract({
	values,
	onChange,
}: {
	values: TradeCaptureValues;
	onChange: (patch: ContractValues) => void;
}) {
	const { data: saved = [], isError } = useSavedSymbols();
	const [isOpenedByHand, setIsOpenedByHand] = useState<boolean>();
	const source = contractSource(values.symbol, values, saved);
	const isFilled =
		source === ContractSource.Saved || source === ContractSource.BuiltIn;
	// A field with an error must be in view, so the form can focus it.
	const isOpen = !isContractValid(values) || (isOpenedByHand ?? !isFilled);
	const hint = tickHint(values);
	return (
		<div className="space-y-2.5">
			{hint && <output className="block text-sm">{hint}</output>}
			<FoldedFields
				title={
					source === ContractSource.None ? "Contract" : describeContract(values)
				}
				hint={SOURCE_TEXT[source]}
				isOpen={isOpen}
				onToggle={(next) => {
					// The browser also sends this event when the form itself opens the fold.
					if (next !== isOpen) setIsOpenedByHand(next);
				}}
			>
				<ContractInputs values={values} onChange={onChange} />
				<p className="text-xs text-muted-foreground">{contractHint(values)}</p>
				{source === ContractSource.Trade && !isError && (
					<SaveSymbolOffer values={values} saved={saved} />
				)}
			</FoldedFields>
			{isError && (
				<p className="text-sm">
					Your saved symbols did not load, so check the contract.
				</p>
			)}
		</div>
	);
}

function SaveSymbolOffer({
	values,
	saved,
}: {
	values: TradeCaptureValues;
	saved: SavedSymbol[];
}) {
	const save = useSaveSymbol();
	const symbol = symbolKey(values.symbol);
	const input = toSavedSymbol(symbol, values);
	if (!input) return null;
	const isSaved = saved.some((item) => item.symbol === symbol);
	return (
		<div className="space-y-1.5">
			<Button
				type="button"
				variant="outline"
				disabled={save.isPending}
				className="h-auto min-h-[30px] whitespace-normal text-left"
				onClick={() =>
					save.mutate(input, {
						onSuccess: () =>
							toast.success(`Your next ${symbol} trades use this contract.`),
					})
				}
			>
				{isSaved
					? `Change the saved symbol ${symbol} to this`
					: `Use this for your next ${symbol} trades`}
			</Button>
			{save.error && (
				<p role="alert" className="text-sm text-warning">
					{`The symbol was not saved. ${save.error.message}`}
				</p>
			)}
		</div>
	);
}
