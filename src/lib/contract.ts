import Decimal from "decimal.js";
import { z } from "zod";
import { findFuture } from "./futures";
import {
	InstrumentKind,
	QuantityUnit,
	resolveInstrumentSpec,
} from "./instruments";
import type { TradeCaptureValues } from "./trade-capture";
import {
	MARKETS,
	type Market,
	optionalPositiveDecimal,
	positiveDecimal,
	SIZE_UNIT_OF,
} from "./trade-risk-schema";

export const MARKET_LABEL: Record<Market, string> = {
	[InstrumentKind.Stock]: "Stock or fund",
	[InstrumentKind.Index]: "Index",
	[InstrumentKind.Cfd]: "CFD",
	[InstrumentKind.Future]: "Future",
	[InstrumentKind.Unit]: "Other",
};

export const SIZE_UNIT_LABEL: Record<QuantityUnit, string> = {
	[QuantityUnit.Shares]: "Shares",
	[QuantityUnit.Contracts]: "Contracts",
	[QuantityUnit.Lots]: "Lots",
	[QuantityUnit.Units]: "Units",
};

/** The same key as `trades.symbol`, so ES and /ES stay two symbols. */
export const symbolKey = (symbol: string) => symbol.trim().toUpperCase();

export const isKnownSymbol = (symbol: string) =>
	Boolean(resolveInstrumentSpec(symbol).quoteCurrency);

export const saveSymbolSchema = z.object({
	symbol: z
		.string()
		.trim()
		.min(1)
		.max(40)
		.transform(symbolKey)
		.refine(
			(symbol) => !isKnownSymbol(symbol),
			"JotTrade already knows the contract of this symbol.",
		),
	market: z.enum(MARKETS),
	sizeUnit: z.enum(QuantityUnit),
	pointValue: positiveDecimal,
	tickSize: optionalPositiveDecimal,
	quoteCurrency: z
		.string()
		.trim()
		.regex(/^[A-Za-z]{3}$/, "Enter a three-letter quote currency, e.g. USD.")
		.transform((text) => text.toUpperCase()),
});
export type SaveSymbolInput = z.input<typeof saveSymbolSchema>;

/** A contract that the trader keeps for the next trades of a symbol. */
export type SavedSymbol = Omit<
	z.output<typeof saveSymbolSchema>,
	"tickSize"
> & {
	id: number;
	tickSize: string | null;
};

const CONTRACT_FIELDS = [
	"market",
	"sizeUnit",
	"pointValue",
	"tickSize",
	"confirmedUnitQuoteCurrency",
] as const satisfies (keyof TradeCaptureValues)[];
export type ContractValues = Pick<
	TradeCaptureValues,
	(typeof CONTRACT_FIELDS)[number]
>;

const NO_CONTRACT: Required<ContractValues> = {
	market: "",
	sizeUnit: "",
	pointValue: "",
	tickSize: "",
	confirmedUnitQuoteCurrency: "",
};

export const hasContractValues = (values: ContractValues) =>
	CONTRACT_FIELDS.some((name) => values[name]);

const findSaved = (symbol: string, saved: SavedSymbol[]) =>
	saved.find((item) => item.symbol === symbolKey(symbol));

export const valuesOfSaved = (
	saved: SavedSymbol,
): Required<ContractValues> => ({
	market: saved.market,
	sizeUnit: saved.sizeUnit,
	pointValue: saved.pointValue,
	tickSize: saved.tickSize ?? "",
	confirmedUnitQuoteCurrency: saved.quoteCurrency,
});

/** The contract that a new symbol starts with: the saved symbol, then the built-in list. */
export function contractDefaults(
	symbol: string,
	saved: SavedSymbol[] = [],
): Required<ContractValues> {
	if (isKnownSymbol(symbol)) return NO_CONTRACT;
	const own = findSaved(symbol, saved);
	if (own) return valuesOfSaved(own);
	const future = findFuture(symbol);
	if (!future?.isCertain) return NO_CONTRACT;
	return {
		market: InstrumentKind.Future,
		sizeUnit: QuantityUnit.Contracts,
		pointValue: future.pointValue,
		tickSize: future.tickSize,
		confirmedUnitQuoteCurrency: "USD",
	};
}

/** Moves the form from one start contract to another. A value that the trader typed stays. */
export function contractPatch(
	values: ContractValues,
	before: ContractValues,
	after: ContractValues,
): ContractValues {
	const isReplaced = (name: keyof ContractValues) =>
		(before[name] ?? "") !== (after[name] ?? "") &&
		(values[name] ?? "") === (before[name] ?? "");
	return Object.fromEntries(
		CONTRACT_FIELDS.filter(isReplaced).map((name) => [name, after[name]]),
	);
}

/** The contract that a form filled itself. No facts while the values are the trader's own. */
export type FilledContract = { symbol: string; facts: ContractValues | null };

/**
 * What a form does after its symbol changes, or after the saved symbols arrive.
 * Returns null when it does nothing.
 */
export function refillContract(
	last: FilledContract,
	symbol: string,
	values: ContractValues,
	saved: SavedSymbol[],
): { filled: FilledContract; patch: ContractValues } | null {
	const isSameSymbol = last.symbol === symbol;
	if (isSameSymbol && !last.facts) return null;
	const before = last.facts ?? contractDefaults(last.symbol, saved);
	const facts = contractDefaults(symbol, saved);
	const isSameStart = CONTRACT_FIELDS.every(
		(name) => (before[name] ?? "") === facts[name],
	);
	if (isSameSymbol && isSameStart) return null;
	return {
		filled: { symbol, facts },
		patch: contractPatch(values, before, facts),
	};
}

export const marketValue = ({ market }: ContractValues): Market =>
	market || InstrumentKind.Unit;

export const sizeUnitValue = (values: ContractValues): QuantityUnit =>
	values.sizeUnit || SIZE_UNIT_OF[marketValue(values)];

const isSameNumber = (left: string, right: string) => {
	try {
		return new Decimal(left).eq(right);
	} catch {
		return left === right;
	}
};

const isSameContract = (left: ContractValues, right: ContractValues) =>
	marketValue(left) === marketValue(right) &&
	sizeUnitValue(left) === sizeUnitValue(right) &&
	isSameNumber(left.pointValue || "1", right.pointValue || "1") &&
	isSameNumber(left.tickSize || "0", right.tickSize || "0") &&
	(left.confirmedUnitQuoteCurrency ?? "").toUpperCase() ===
		(right.confirmedUnitQuoteCurrency ?? "").toUpperCase();

export const ContractSource = {
	Trade: "TRADE",
	Saved: "SAVED",
	BuiltIn: "BUILT_IN",
	None: "NONE",
} as const;
export type ContractSource =
	(typeof ContractSource)[keyof typeof ContractSource];

/** Where the contract in the form comes from. */
export function contractSource(
	symbol: string,
	values: ContractValues,
	saved: SavedSymbol[],
): ContractSource {
	const start = contractDefaults(symbol, saved);
	if (!isSameContract(values, start)) return ContractSource.Trade;
	if (findSaved(symbol, saved)) return ContractSource.Saved;
	return hasContractValues(start)
		? ContractSource.BuiltIn
		: ContractSource.None;
}

export const contractInputOf = (
	symbol: string,
	values: ContractValues,
): SaveSymbolInput => ({
	symbol,
	market: marketValue(values),
	sizeUnit: sizeUnitValue(values),
	pointValue: values.pointValue || "1",
	tickSize: values.tickSize ?? "",
	quoteCurrency: values.confirmedUnitQuoteCurrency ?? "",
});

/** The contract in the form as a saved symbol, or null while a fact is missing or wrong. */
export function toSavedSymbol(symbol: string, values: ContractValues) {
	const input = contractInputOf(symbol, values);
	return saveSymbolSchema.safeParse(input).success ? input : null;
}

const grouped = (value: string) => {
	const [whole, decimals] = new Decimal(value).toFixed().split(".");
	const text = BigInt(whole).toLocaleString("en-US");
	return decimals ? `${text}.${decimals}` : text;
};

/** "Future, 50 USD a point, in contracts". */
export function describeContract(values: ContractValues) {
	const point = positiveDecimal.safeParse(values.pointValue || "1");
	return [
		MARKET_LABEL[marketValue(values)],
		values.confirmedUnitQuoteCurrency &&
			point.success &&
			`${grouped(point.data)} ${values.confirmedUnitQuoteCurrency.toUpperCase()} a point`,
		`in ${sizeUnitValue(values).toLowerCase()}`,
	]
		.filter(Boolean)
		.join(", ");
}

const PRICE_NAMES = [
	["entryPrice", "entry"],
	["initialStopPrice", "stop"],
	["targetPrice", "target"],
	["exitPrice", "exit"],
] as const;

const PRICE_LIST = new Intl.ListFormat("en-US");

// Enough digits that the remainder of any price in a form is exact.
const Exact = Decimal.clone({ precision: 100 });

function isOffTick(price: string | null | undefined, tick: string) {
	const parsed = positiveDecimal.safeParse(price ?? "");
	return parsed.success && !new Exact(parsed.data).mod(tick).isZero();
}

/** "ES moves in steps of 0.25. Check the entry and the stop." It never stops a save. */
export function tickHint(values: TradeCaptureValues): string | null {
	const tick = positiveDecimal.safeParse(values.tickSize ?? "");
	if (!tick.success || isKnownSymbol(values.symbol)) return null;
	const names = PRICE_NAMES.flatMap(([name, label]) =>
		isOffTick(values[name], tick.data) ? [`the ${label}`] : [],
	);
	if (!names.length) return null;
	const list = PRICE_LIST.format(names);
	return `${symbolKey(values.symbol)} moves in steps of ${grouped(tick.data)}. Check ${list}.`;
}
