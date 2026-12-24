import { FINDING_MIN_TRADES } from "./insights";
import { UNAVAILABLE } from "./metric";

/** A quiet button inside a table row. */
export const ROW_ACTION_CLASS =
	"h-6 rounded-sm bg-secondary px-2 text-xs font-normal text-muted-foreground hover:text-foreground pointer-coarse:h-9 max-md:mt-1";

/** An action under a sentence: plain text that underlines under the pointer. */
export const PLAIN_ACTION_CLASS =
	"h-6 px-0 text-sm font-normal text-muted-foreground underline-offset-4 hover:bg-transparent hover:text-foreground hover:underline pointer-coarse:h-9 pointer-coarse:px-0";

export const FEW_TRADES = "Few trades";

export const isFew = (count: number) => count < FINDING_MIN_TRADES;

/** "+0.44R". A value that rounds to zero has no sign. */
export function averageRText(value: number | null, digits = 2) {
	if (value === null) return UNAVAILABLE;
	const text = Math.abs(value).toFixed(digits);
	if (Number(text) === 0) return `${text}R`;
	return `${value < 0 ? "-" : "+"}${text}R`;
}

export const winRateText = (winRate: number | null) =>
	winRate === null ? UNAVAILABLE : `${winRate.toFixed(0)}%`;

/** An R needs the stop of the original plan, so a page says when only some trades have one. */
export const rCoverage = (text: string, withR: number, closedTrades: number) =>
	withR > 0 && withR < closedTrades
		? `${text}. ${withR} of ${closedTrades} closed trades have an R.`
		: text;

/** "Dec 24", with the year only when it is not this year. */
export function dayText(value: Date) {
	const date = new Date(value);
	const isThisYear = date.getFullYear() === new Date().getFullYear();
	return date.toLocaleDateString("en-US", {
		month: "short",
		day: "numeric",
		year: isThisYear ? undefined : "numeric",
	});
}
