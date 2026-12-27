import { resolveInstrumentSpec } from "./instruments";
import type { TradeCaptureValues } from "./trade-capture";

/** The dollars of a price move of 1.00, for one contract. From the contract sizes of CME Group. */
const FUTURES_POINT_VALUE = new Map<string, number>([
	["ES", 50],
	["MES", 5],
	["NQ", 20],
	["MNQ", 2],
	["YM", 5],
	["MYM", 0.5],
	["RTY", 50],
	["M2K", 5],
	["CL", 1000],
	["QM", 500],
	["MCL", 100],
	["NG", 10_000],
	["RB", 42_000],
	["HO", 42_000],
	["GC", 100],
	["MGC", 10],
	["SI", 5000],
	["SIL", 1000],
	["HG", 25_000],
	["PL", 50],
	["ZB", 1000],
	["UB", 1000],
	["ZN", 1000],
	["TN", 1000],
	["ZF", 1000],
	["ZT", 2000],
	// Grains and livestock have prices in cents, so a move of 1.00 is one cent.
	["ZC", 50],
	["ZS", 50],
	["ZW", 50],
	["ZL", 600],
	["ZM", 100],
	["HE", 400],
	["LE", 400],
	["GF", 500],
	["6A", 100_000],
	["6B", 62_500],
	["6C", 100_000],
	["6E", 125_000],
	["6J", 12_500_000],
	["6N", 100_000],
	["6S", 125_000],
]);

/** Without a contract month, each of these is more likely the stock or the fund. */
const LIKELY_STOCKS = new Set([
	"NG",
	"SI",
	"SIL",
	"HG",
	"PL",
	"ZS",
	"ZM",
	"HE",
	"LE",
	"GF",
]);

const EXCHANGE_PREFIX = /^[A-Z_]+:/;
const CONTINUOUS = /\d!$/;
const CONTRACT_MONTH = /(?:[FGHJKMNQUVXZ](?:\d{1,2}|20\d{2})| \d{2}-\d{2})$/;

type Future = { root: string; pointValue: string; isCertain: boolean };

/** Reads ES, /ES, ES1!, CME_MINI:ES1!, ESZ6, ESZ2026 and "ES 12-26". */
export function findFuture(symbol: string): Future | null {
	const text = symbol.trim().toUpperCase().replace(EXCHANGE_PREFIX, "");
	const name = text.replace(/^[/@]/, "").replace(CONTINUOUS, "");
	const isMarked = name !== text;
	for (const root of [name, name.replace(CONTRACT_MONTH, "")]) {
		const value = FUTURES_POINT_VALUE.get(root);
		if (value)
			return {
				root,
				pointValue: String(value),
				isCertain: isMarked || root !== name || !LIKELY_STOCKS.has(root),
			};
	}
	return null;
}

type ContractFields = Pick<
	TradeCaptureValues,
	"pointValue" | "confirmedUnitQuoteCurrency"
>;

const NO_CONTRACT = { pointValue: "", confirmedUnitQuoteCurrency: "" };

/** The point value and the currency that a new symbol starts with. The trader can change both. */
export function contractDefaults(symbol: string): Required<ContractFields> {
	const future = findFuture(symbol);
	if (!future?.isCertain || resolveInstrumentSpec(symbol).quoteCurrency)
		return NO_CONTRACT;
	return { pointValue: future.pointValue, confirmedUnitQuoteCurrency: "USD" };
}

/** What a change of symbol changes. A value that the trader typed stays. */
export function contractPatch(
	values: ContractFields,
	previousSymbol: string,
	symbol: string,
): ContractFields {
	const before = contractDefaults(previousSymbol);
	const after = contractDefaults(symbol);
	const patch: ContractFields = {};
	for (const name of ["pointValue", "confirmedUnitQuoteCurrency"] as const)
		if (before[name] !== after[name] && (values[name] ?? "") === before[name])
			patch[name] = after[name];
	return patch;
}
