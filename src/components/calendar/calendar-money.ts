import { type FormatMoney, HIDDEN_MONEY } from "@/lib/currency";
import { MetricTone, toneOf } from "@/lib/metric";

/** The result with its sign, and no sign for zero. */
export function formatResult(
	value: number,
	currency: string,
	formatMoney: FormatMoney,
) {
	if (toneOf(value) === MetricTone.Neutral) return formatMoney(0, currency);
	return formatMoney(value, currency, { signed: true });
}

/** Whole units, but cents for a result below one unit, so a small loss is not "-$0". */
export function formatWholeResult(
	value: number,
	currency: string,
	formatMoney: FormatMoney,
) {
	if (toneOf(value) === MetricTone.Neutral)
		return formatMoney(0, currency, { maximumFractionDigits: 0 });
	if (Math.abs(value) < 1) return formatResult(value, currency, formatMoney);
	return formatMoney(value, currency, {
		signed: true,
		maximumFractionDigits: 0,
	});
}

const NARROW_LIMIT = 100_000;

/** Whole units, and "+125K" for an amount that is too wide for a column of a year. */
export const formatNarrowResult = (
	value: number,
	currency: string,
	formatMoney: FormatMoney,
) =>
	Math.abs(value) < NARROW_LIMIT || formatMoney === HIDDEN_MONEY.formatMoney
		? formatWholeResult(value, currency, formatMoney)
		: formatCompactResult(value);

const COMPACT = new Intl.NumberFormat("en-US", {
	notation: "compact",
	maximumFractionDigits: 1,
	signDisplay: "exceptZero",
});

/** For a narrow cell, without the currency so that it fits at 320px: "+485", "-15K". */
export function formatCompactResult(value: number) {
	const size = Math.abs(value);
	if (toneOf(value) === MetricTone.Neutral) return "0";
	if (size < 1) return `${value > 0 ? "+" : "-"}${size.toFixed(2)}`;
	return COMPACT.format(
		size < 1000 ? Math.round(value) : roundThousands(value),
	);
}

/** One decimal under ten thousand, and none above it. */
const roundThousands = (value: number) =>
	Math.abs(value) < 10_000 ? value : Math.round(value / 1000) * 1000;
