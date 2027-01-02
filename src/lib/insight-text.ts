import { FINDING_MIN_TRADES } from "./insights";
import { UNAVAILABLE } from "./metric";
import { plural } from "./risk-rule-format";
import { type DayClock, tradingDay } from "./trading-day";

/** A quiet button inside a table row. */
export const ROW_ACTION_CLASS =
	"h-6 rounded-sm bg-secondary px-2 text-xs font-normal text-muted-foreground hover:text-foreground pointer-coarse:h-9 max-md:mt-1";

/** An action under a sentence: plain text that underlines under the pointer. */
export const PLAIN_ACTION_CLASS =
	"h-6 px-0 text-sm font-normal text-muted-foreground underline-offset-4 hover:bg-transparent hover:text-foreground hover:underline pointer-coarse:h-9 pointer-coarse:px-0";

/** "7 wins, 3 losses", and the breakeven trades when there are some. */
export const recordText = (wins: number, losses: number, breakeven: number) =>
	[
		plural(wins, "win"),
		plural(losses, "loss", "losses"),
		breakeven > 0 && `${breakeven} breakeven`,
	]
		.filter(Boolean)
		.join(", ");

export const FEW_TRADES = "Few trades";

export const isFew = (count: number) => count < FINDING_MIN_TRADES;

/** One line for a whole table or chart. Null when each part has enough trades. */
export function fewNote(
	counts: number[],
	/** One part of the table or chart. */
	item: string,
	/** How such a part looks when the others have enough trades. */
	mark: string,
) {
	if (!counts.some(isFew)) return null;
	return counts.every(isFew)
		? `${FEW_TRADES}: every ${item} has fewer than ${FINDING_MIN_TRADES}.`
		: `${FEW_TRADES}: ${mark} has fewer than ${FINDING_MIN_TRADES}.`;
}

/** Only the parts that differ from the others get the mark. The line names the rest. */
export const isMarkedFew = (count: number, counts: number[]) =>
	isFew(count) && !counts.every(isFew);

/** "+0.44R". A value that rounds to zero has no sign. */
export function averageRText(value: number | null, digits = 2) {
	if (value === null) return UNAVAILABLE;
	const text = Math.abs(value).toFixed(digits);
	if (Number(text) === 0) return `${text}R`;
	return `${value < 0 ? "-" : "+"}${text}R`;
}

export const winRateText = (winRate: number | null) =>
	winRate === null ? UNAVAILABLE : `${winRate.toFixed(0)}%`;

/** One quiet line beside a win rate. Null without an average win and an average loss. */
export function neededWinRateText(
	neededWinRate: number | null,
	/** The wins and losses of the rate, where nothing else on the page says that there are few. */
	decidedTrades?: number,
) {
	if (neededWinRate === null) return null;
	const few =
		decidedTrades !== undefined && isFew(decidedTrades)
			? ` ${FEW_TRADES}.`
			: "";
	return `You need ${winRateText(neededWinRate)} at your average win and loss.${few}`;
}

/** An R needs the stop of the original plan, so a page says when only some trades have one. */
export const rCoverage = (text: string, withR: number, closedTrades: number) =>
	withR > 0 && withR < closedTrades
		? `${text}. ${withR} of ${closedTrades} closed trades have an R.`
		: text;

/** The trading day of an instant: "Dec 24", with the year only when it is not this year. */
export function dayText(value: Date, clock: DayClock) {
	const day = tradingDay(new Date(value), clock);
	const isThisYear =
		day.slice(0, 4) === tradingDay(new Date(), clock).slice(0, 4);
	return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", {
		timeZone: "UTC",
		month: "short",
		day: "numeric",
		year: isThisYear ? undefined : "numeric",
	});
}
