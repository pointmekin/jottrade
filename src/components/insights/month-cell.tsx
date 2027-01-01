import { Link, useSearch } from "@tanstack/react-router";
import {
	formatNarrowResult,
	formatResult,
} from "@/components/calendar/calendar-money";
import { resultTint } from "@/components/calendar/result-tint";
import { useCurrency } from "@/hooks/use-currency";
import { useMoney } from "@/hooks/use-money";
import { tradesOfDays } from "@/lib/calendar-days";
import type { FormatMoney } from "@/lib/currency";
import { UNAVAILABLE } from "@/lib/metric";
import {
	isOnlyPartial,
	monthBounds,
	monthText,
	returnText,
} from "@/lib/month-text";
import type { MonthResult } from "@/lib/monthly-results";
import { plural } from "@/lib/risk-rule-format";
import { cn } from "@/lib/utils";

export const ReturnUnit = { Percent: "percent", Amount: "amount" } as const;
export type ReturnUnit = (typeof ReturnUnit)[keyof typeof ReturnUnit];

/** The largest month in each unit, which has the full tint. Null while amounts are hidden. */
export type Largest = Record<ReturnUnit, number | null>;

const CELL =
	"flex h-full min-h-[35px] min-w-0 flex-col justify-center rounded-sm px-1.5 py-1 text-right text-sm tabular-nums whitespace-nowrap pointer-coarse:min-h-10";

function detailOf(
	result: MonthResult,
	currency: string,
	formatMoney: FormatMoney,
) {
	const { amount, percent, startBalance, netDeposits, closedTrades } = result;
	return [
		amount === null
			? "result not known"
			: formatResult(amount, currency, formatMoney),
		percent !== null && returnText(percent),
		isOnlyPartial(result)
			? "no trade closed, partial exits only"
			: plural(closedTrades, "closed trade"),
		startBalance === null
			? "balance at the start not known"
			: `balance at the start ${formatMoney(startBalance, currency)}`,
		netDeposits !== 0 &&
			`deposits minus withdrawals ${formatMoney(netDeposits, currency, { signed: true })}`,
	]
		.filter(Boolean)
		.join(", ");
}

/** One month with its result. It opens the trades of the same days. */
export function MonthCell({
	result,
	unit,
	largest,
	isWide,
	name,
}: {
	result: MonthResult | null;
	unit: ReturnUnit;
	largest: Largest;
	/** A row of 12 months has no room for cents. */
	isWide: boolean;
	/** The month above the value, where no column head names it. */
	name?: string;
}) {
	const search = useSearch({ from: "/_authenticated/insights" });
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const heading = name && (
		<span className="text-left text-xs text-faint">{name}</span>
	);
	if (!result)
		return (
			<span className={CELL}>
				{heading}
				<span className="sr-only">No result</span>
				{name && <span aria-hidden>&nbsp;</span>}
			</span>
		);
	const { month, amount, percent } = result;
	const shownUnit = percent === null ? ReturnUnit.Amount : unit;
	// The tint follows the percent as it is written, so "0.0%" is neutral.
	const value =
		shownUnit === ReturnUnit.Percent && percent !== null
			? Number(percent.toFixed(1))
			: amount;
	const format = isWide ? formatNarrowResult : formatResult;
	const text =
		shownUnit === ReturnUnit.Percent && percent !== null
			? returnText(percent)
			: amount !== null && format(amount, currency, formatMoney);
	// The list of Trades does not have a position that closed in a later month. Calendar shows its exits.
	const target = isOnlyPartial(result)
		? ({
				to: "/calendar",
				search: {
					...search,
					year: Number(month.slice(0, 4)),
					month: Number(month.slice(5)),
				},
			} as const)
		: ({
				to: "/trades",
				search: tradesOfDays(search, ...monthBounds(month)),
			} as const);
	const detail = `${monthText(month)}, ${detailOf(result, currency, formatMoney)}`;
	return (
		<Link
			{...target}
			aria-label={`${detail}. Open in ${isOnlyPartial(result) ? "Calendar" : "Trades"}`}
			title={detail}
			style={{
				background:
					value === null ? undefined : resultTint(value, largest[shownUnit]),
			}}
			className={cn(CELL, "bg-secondary hover:outline hover:outline-edge")}
		>
			{heading}
			<span>{text || UNAVAILABLE}</span>
		</Link>
	);
}
