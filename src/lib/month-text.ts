import {
	lastDayOfMonth,
	type MonthResult,
	NoPercentReason,
} from "./monthly-results";
import { plural } from "./risk-rule-format";

const MONTH = new Intl.DateTimeFormat("en-US", {
	timeZone: "UTC",
	month: "short",
});

export const MONTH_NAMES = Array.from({ length: 12 }, (_, index) =>
	MONTH.format(new Date(Date.UTC(2026, index, 1))),
);

export const ReturnUnit = { Percent: "percent", Amount: "amount" } as const;
export type ReturnUnit = (typeof ReturnUnit)[keyof typeof ReturnUnit];

/** "Mar 2026", for a month in `YYYY-MM`. */
export const monthText = (month: string) =>
	`${MONTH_NAMES[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`;

/** The first and the last day of a month, for a link to Trades. */
export const monthBounds = (month: string) =>
	[`${month}-01`, lastDayOfMonth(month)] as const;

/** "+3.1%". A value that rounds to zero has no sign. */
export function returnText(percent: number) {
	const size = Math.abs(percent);
	const text = size.toLocaleString("en-US", {
		minimumFractionDigits: size < 1000 ? 1 : 0,
		maximumFractionDigits: size < 1000 ? 1 : 0,
	});
	if (Number(text) === 0) return "0.0%";
	return `${percent < 0 ? "-" : "+"}${text}%`;
}

const NAMED_MONTHS = 3;
const LIST = new Intl.ListFormat("en-US");

/** "Jan 2026 and Mar 2026", or "14 months". */
function monthsText(months: MonthResult[]) {
	if (months.length > NAMED_MONTHS) return `${months.length} months`;
	return LIST.format(months.map(({ month }) => monthText(month)));
}

const REASON_TEXT: Record<NoPercentReason, string> = {
	[NoPercentReason.NoDeposit]:
		"no deposit is recorded before it starts, so the balance is not known",
	[NoPercentReason.StartedInMonth]:
		"the first deposit came during the month, so there is no balance at its start",
	[NoPercentReason.NoBalance]:
		"an account with a result in it started with a balance of zero or less",
	[NoPercentReason.NoResult]: "a closed trade in it or before it has no result",
};

/** Why months show an amount in place of a percent, one sentence for each reason. */
export const noPercentNotes = (months: MonthResult[]) =>
	(Object.keys(REASON_TEXT) as NoPercentReason[]).flatMap((reason) => {
		const own = months.filter(({ noPercent }) => noPercent === reason);
		return own.length
			? [`No percent for ${monthsText(own)}: ${REASON_TEXT[reason]}.`]
			: [];
	});

export const isOnlyPartial = ({ closedTrades }: MonthResult) =>
	closedTrades === 0;

/** What a reader must know to compare the months with Trades. */
export function monthNotes(months: MonthResult[], hasAdjustments: boolean) {
	const partial = months.filter(isOnlyPartial);
	const incomplete = months.filter(({ withoutResult }) => withoutResult > 0);
	const missing = incomplete.reduce(
		(sum, { withoutResult }) => sum + withoutResult,
		0,
	);
	return [
		partial.length > 0 &&
			`No trade closed in ${monthsText(partial)}. The result comes from partial exits.`,
		months.some(({ differsFromTrades }) => differsFromTrades) &&
			"Some positions are still open, or have exits in more than one month. Each exit counts in its own month, as in Calendar. Trades counts the whole position in the month of its last exit, when it is closed.",
		missing > 0 &&
			`${plural(missing, "closed trade")} without a result ${missing === 1 ? "is" : "are"} not in ${monthsText(incomplete)}.`,
		hasAdjustments &&
			"Broker adjustments, such as swaps and dividends, are not in these months.",
	].filter((note) => note !== false);
}
