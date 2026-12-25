import Decimal from "decimal.js";
import { type InstrumentSpec, resolveInstrumentSpec } from "@/lib/instruments";
import { UNAVAILABLE } from "@/lib/metric";

const MAX_DECIMALS = 4;
const METAL_DECIMALS = 3;
const MONEY_DECIMALS = 2;
/** From this price up, a stock, an index or a coin moves in cents. */
const CENTS_FROM = 100;
/** Four decimals of a smaller price keep one digit or none, so it keeps four digits. */
const SMALL_PRICE = 0.01;

/** A pair quoted in yen has three decimals, gold has three, and nothing has more than four. */
function decimalsOf({ kind, pipSize }: InstrumentSpec, price: Decimal) {
	if (kind === "METAL") return METAL_DECIMALS;
	if (kind === "FOREX" && pipSize)
		return Math.min(MAX_DECIMALS, Math.round(-Math.log10(pipSize)) + 1);
	if (price.isInteger()) return 0;
	if (price.abs().gte(CENTS_FROM)) return MONEY_DECIMALS;
	// "0.5" is written "0.50", and "2.3451" keeps its digits.
	return Math.min(
		MAX_DECIMALS,
		Math.max(MONEY_DECIMALS, price.toDecimalPlaces(MAX_DECIMALS).dp()),
	);
}

const withThousands = (text: string) => {
	const [whole, decimals] = text.split(".");
	const grouped = BigInt(whole).toLocaleString("en-US");
	return decimals === undefined ? grouped : `${grouped}.${decimals}`;
};

/** A price to read, rounded for its instrument. The stored price and the edit fields keep every digit. */
export function formatInstrumentPrice(
	value: string | number | null | undefined,
	symbol: string,
): string {
	if (value === null || value === undefined || String(value).trim() === "")
		return UNAVAILABLE;
	try {
		const price = new Decimal(value);
		if (!price.isFinite()) return UNAVAILABLE;
		const spec = resolveInstrumentSpec(symbol);
		const isSmall = !price.isZero() && price.abs().lt(SMALL_PRICE);
		const text = isSmall
			? price.toSignificantDigits(MAX_DECIMALS).toFixed()
			: withThousands(price.toFixed(decimalsOf(spec, price)));
		return spec.quoteCurrency ? `${text} ${spec.quoteCurrency}` : text;
	} catch {
		return UNAVAILABLE;
	}
}
