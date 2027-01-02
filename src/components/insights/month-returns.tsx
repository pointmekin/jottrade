import { useState } from "react";
import {
	formatNarrowResult,
	formatResult,
} from "@/components/calendar/calendar-money";
import { InsightSection } from "@/components/insights/insight-section";
import { type Largest, MonthCell } from "@/components/insights/month-cell";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useCurrency } from "@/hooks/use-currency";
import { useInsightScope } from "@/hooks/use-insights";
import { useMoney } from "@/hooks/use-money";
import { isTradeAttributeFiltered } from "@/lib/analysis-scope";
import { UNAVAILABLE } from "@/lib/metric";
import {
	MONTH_NAMES,
	monthNotes,
	noPercentNotes,
	ReturnUnit,
	returnText,
} from "@/lib/month-text";
import {
	type MonthResult,
	type YearResults,
	yearRows,
} from "@/lib/monthly-results";

const UNITS = {
	[ReturnUnit.Percent]: "Percent",
	[ReturnUnit.Amount]: "Amount",
};
const HEAD = "h-[30px] px-1.5 text-xs font-normal text-faint";

type Part = { years: YearResults[]; unit: ReturnUnit; largest: Largest };

function YearTotal({
	year: { amount, percent },
	unit,
	isWide,
}: {
	year: YearResults;
	unit: ReturnUnit;
	isWide: boolean;
}) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	if (unit === ReturnUnit.Percent && percent !== null)
		return returnText(percent);
	if (amount === null) return UNAVAILABLE;
	const format = isWide ? formatNarrowResult : formatResult;
	return format(amount, currency, formatMoney);
}

function MonthTable({ years, unit, largest }: Part) {
	return (
		<table className="w-full table-fixed border-separate border-spacing-0.5 text-sm @max-[60rem]:hidden">
			<caption className="sr-only">
				Result of each month. Each month opens its trades.
			</caption>
			<thead>
				<tr>
					<th
						scope="col"
						className="w-11 text-left text-xs font-normal text-faint"
					>
						Year
					</th>
					{MONTH_NAMES.map((name) => (
						<th key={name} scope="col" className={`${HEAD} text-right`}>
							{name}
						</th>
					))}
					<th scope="col" className={`${HEAD} w-20 text-right`}>
						Total
					</th>
				</tr>
			</thead>
			<tbody>
				{years.map((year) => (
					<tr key={year.year} className="h-[35px]">
						<th scope="row" className="text-left font-normal">
							{year.year}
						</th>
						{year.months.map((result, index) => (
							<td key={MONTH_NAMES[index]} className="p-0">
								<MonthCell
									result={result}
									unit={unit}
									largest={largest}
									isWide
								/>
							</td>
						))}
						<td className="px-1.5 text-right font-medium whitespace-nowrap tabular-nums">
							<YearTotal year={year} unit={unit} isWide />
						</td>
					</tr>
				))}
			</tbody>
		</table>
	);
}

/** Twelve columns do not fit on a phone, so each year is a block there, without the months that have no result. */
function MonthBlocks({ years, unit, largest }: Part) {
	return (
		<div className="space-y-5 @min-[60rem]:hidden">
			{years.map((year) => (
				<section key={year.year} aria-label={year.year}>
					<h3 className="mb-1.5 flex justify-between text-sm font-medium">
						{year.year}
						<span className="tabular-nums">
							<span className="sr-only">Total </span>
							<YearTotal year={year} unit={unit} isWide={false} />
						</span>
					</h3>
					<ul className="grid grid-cols-3 gap-1 @xl:grid-cols-6">
						{year.months.map(
							(result, index) =>
								result && (
									<li key={MONTH_NAMES[index]} className="min-w-0">
										<MonthCell
											result={result}
											unit={unit}
											largest={largest}
											isWide={false}
											name={MONTH_NAMES[index]}
										/>
									</li>
								),
						)}
					</ul>
				</section>
			))}
		</div>
	);
}

const largestOf = (values: (number | null)[]) =>
	Math.max(0, ...values.map((value) => Math.abs(value ?? 0)));

function Notes({
	months,
	hasAdjustments,
	isPercent,
	isFiltered,
	hasYearWithoutPercent,
}: {
	months: MonthResult[];
	hasAdjustments: boolean;
	isPercent: boolean;
	isFiltered: boolean;
	hasYearWithoutPercent: boolean;
}) {
	const notes = [
		...(isPercent ? noPercentNotes(months) : []),
		isPercent &&
			hasYearWithoutPercent &&
			"A year shows its amount when one of its months has no percent, or lost the whole balance.",
		isPercent &&
			isFiltered &&
			"The filters choose the trades. The balance stays the whole account.",
		...monthNotes(months, hasAdjustments),
	].filter((note) => note !== false);
	if (!notes.length) return null;
	return (
		<ul className="space-y-1 pt-1 text-xs text-muted-foreground">
			{notes.map((note) => (
				<li key={note}>{note}</li>
			))}
		</ul>
	);
}

/** Which months were good. Every month of the account shows whole, whatever days the strip has. */
export function MonthReturns({
	months,
	hasAdjustments,
}: {
	months: MonthResult[];
	hasAdjustments: boolean;
}) {
	const { isHidden } = useMoney();
	const isFiltered = isTradeAttributeFiltered(useInsightScope().scope);
	const hasPercent = months.some(({ percent }) => percent !== null);
	const [chosen, setUnit] = useState<ReturnUnit>();
	const unit = chosen ?? (hasPercent ? ReturnUnit.Percent : ReturnUnit.Amount);
	const isPercent = unit === ReturnUnit.Percent;
	const years = yearRows(months);
	const largest = {
		[ReturnUnit.Percent]: largestOf(months.map(({ percent }) => percent)),
		[ReturnUnit.Amount]: isHidden
			? null
			: largestOf(months.map(({ amount }) => amount)),
	};
	return (
		<InsightSection
			title="Each month"
			detail={
				isPercent
					? "All months, whatever days you chose. Percent of the balance at the start of the month. Deposits and withdrawals are not a result. A year multiplies its months."
					: "All months, whatever days you chose. Trades only, after fees, without deposits and withdrawals."
			}
			actions={
				<SegmentedControl<ReturnUnit>
					label="Show each month as"
					options={UNITS}
					value={unit}
					onChange={setUnit}
				/>
			}
		>
			<div className="@container">
				<MonthTable years={years} unit={unit} largest={largest} />
				<MonthBlocks years={years} unit={unit} largest={largest} />
			</div>
			<Notes
				months={months}
				hasAdjustments={hasAdjustments}
				isPercent={isPercent}
				isFiltered={isFiltered}
				hasYearWithoutPercent={years.some(({ percent }) => percent === null)}
			/>
		</InsightSection>
	);
}
