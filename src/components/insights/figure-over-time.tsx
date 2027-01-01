import { Link, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import {
	FigurePlot,
	type FigurePlotPoint,
} from "@/components/insights/figure-plot";
import { InsightSection } from "@/components/insights/insight-section";
import { NoR } from "@/components/insights/no-r";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useCurrency } from "@/hooks/use-currency";
import { useDayClock } from "@/hooks/use-day-clock";
import { useMoney } from "@/hooks/use-money";
import { tradesOfDays } from "@/lib/calendar-days";
import {
	countOf,
	type FigurePoint,
	FigureStep,
	plottedPoints,
	shownDays,
	TimeFigure,
} from "@/lib/figure-over-time";
import {
	averageRText,
	FEW_TRADES,
	isFew,
	PLAIN_ACTION_CLASS,
	winRateText,
} from "@/lib/insight-text";
import { FINDING_MIN_TRADES } from "@/lib/insights";
import { type ScopeSearch, toSelection } from "@/lib/journal-search";
import { MONTH_NAMES, monthText } from "@/lib/month-text";
import { plural } from "@/lib/risk-rule-format";
import { TradeStatus } from "@/lib/trade";
import type { PerformanceInsights } from "@/server/getInsights";

const FIGURES: Record<TimeFigure, string> = {
	[TimeFigure.WinRate]: "Win rate",
	[TimeFigure.ProfitFactor]: "Profit factor",
	[TimeFigure.AverageR]: "Average R",
	[TimeFigure.AverageTrade]: "Average trade",
};

const STEPS = { [FigureStep.Month]: "By month", [FigureStep.Week]: "By week" };

const EMPTY: Record<TimeFigure, string> = {
	[TimeFigure.WinRate]: "No trade here won or lost, so there is no win rate.",
	[TimeFigure.ProfitFactor]:
		"No trade here lost, so there is no profit factor.",
	[TimeFigure.AverageR]: "",
	[TimeFigure.AverageTrade]: "No closed trade here.",
};

const dayText = (day: string) =>
	`${MONTH_NAMES[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8))}`;

/** "Jan 12 to Jan 31, 2026". A week can also cross two years. */
function daysText({ from, to }: { from: string; to: string }) {
	const isOneYear = from.slice(0, 4) === to.slice(0, 4);
	const first = isOneYear
		? dayText(from)
		: `${dayText(from)}, ${from.slice(0, 4)}`;
	return `${first} to ${dayText(to)}, ${to.slice(0, 4)}`;
}

/** The axis of a figure. A win rate is always from 0% to 100%, so a small change looks small. */
function axisOf(figure: TimeFigure, values: number[]) {
	if (figure === TimeFigure.WinRate) return { min: 0, max: 100, base: 0 };
	if (figure === TimeFigure.ProfitFactor)
		return { min: 0, max: Math.max(1, ...values), base: 1 };
	return { min: Math.min(0, ...values), max: Math.max(0, ...values), base: 0 };
}

function useFigureText(figure: TimeFigure) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	return (value: number) => {
		if (figure === TimeFigure.WinRate) return winRateText(value);
		if (figure === TimeFigure.ProfitFactor) return value.toFixed(2);
		if (figure === TimeFigure.AverageR) return averageRText(value);
		return formatMoney(value, currency, { signed: true });
	};
}

type Row = FigurePlotPoint & { search: ScopeSearch };

function useRows(points: FigurePoint[], figure: TimeFigure, step: FigureStep) {
	const search = useSearch({ from: "/_authenticated/insights" });
	const clock = useDayClock();
	const textOf = useFigureText(figure);
	return plottedPoints(points, figure).map((point): Row => {
		const days = shownDays(point, toSelection(search), clock);
		const isWhole = days.from === point.from && days.to === point.to;
		const count = countOf(point, figure);
		const few = isFew(count);
		const trades =
			figure === TimeFigure.AverageR && count < point.count
				? `${count} of ${plural(point.count, "trade")} with an R`
				: plural(count, "trade");
		const month = monthText(point.from.slice(0, 7));
		return {
			...point,
			name: isWhole && step === FigureStep.Month ? month : daysText(days),
			tick: step === FigureStep.Month ? month : dayText(point.from),
			valueText: textOf(point.value),
			tradesText: few ? `${trades}. ${FEW_TRADES}` : trades,
			isFew: few,
			search: {
				...tradesOfDays(search, days.search.from, days.search.to),
				status: TradeStatus.Closed,
			},
		};
	});
}

function FigureTable({
	label,
	head,
	rows,
}: {
	label: string;
	head: string;
	rows: Row[];
}) {
	return (
		<table className="w-full max-w-xl text-sm">
			<caption className="sr-only">{`${label}. Each row opens its trades.`}</caption>
			<thead>
				<tr className="h-[30px] text-xs text-faint">
					<th scope="col" className="text-left font-normal">
						Days
					</th>
					<th scope="col" className="text-right font-normal">
						Trades
					</th>
					<th scope="col" className="text-right font-normal">
						{head}
					</th>
				</tr>
			</thead>
			<tbody>
				{rows.map((row) => (
					<tr
						key={row.from}
						className="relative h-[35px] rounded-md hover:bg-hover pointer-coarse:h-10"
					>
						<th scope="row" className="pr-3 text-left font-normal">
							<Link
								to="/trades"
								search={row.search}
								aria-label={`Open ${plural(row.count, "trade")} of ${row.name}`}
								className="after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:rounded-md focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring"
							>
								{row.name}
							</Link>
							{row.isFew && (
								<span className="ml-1.5 whitespace-nowrap text-xs text-faint">
									{FEW_TRADES}
								</span>
							)}
						</th>
						<td className="text-right tabular-nums">{row.count}</td>
						<td className="text-right tabular-nums">{row.valueText}</td>
					</tr>
				))}
			</tbody>
		</table>
	);
}

function FigureLine({
	rows,
	figure,
	step,
}: {
	rows: Row[];
	figure: TimeFigure;
	step: FigureStep;
}) {
	const [isTable, setIsTable] = useState(false);
	const textOf = useFigureText(figure);
	const label = `${FIGURES[figure]} ${STEPS[step].toLowerCase()}`;
	const { min, max, base } = axisOf(
		figure,
		rows.map(({ value }) => value),
	);
	const axisText = (value: number) => {
		if (value !== 0) return textOf(value);
		return figure === TimeFigure.WinRate ? "0%" : "0";
	};
	return (
		<>
			{isTable ? (
				<FigureTable label={label} head={FIGURES[figure]} rows={rows} />
			) : (
				<div className="pt-3">
					<FigurePlot
						label={label}
						points={rows}
						range={{ min, max }}
						base={base}
						axisText={axisText}
					/>
				</div>
			)}
			<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
				<p className="text-xs text-muted-foreground">
					{!isTable &&
						rows.some((row) => row.isFew) &&
						`${FEW_TRADES}: a hollow point has fewer than ${FINDING_MIN_TRADES}.`}
				</p>
				<Button
					variant="ghost"
					size="sm"
					className={PLAIN_ACTION_CLASS}
					onClick={() => setIsTable(!isTable)}
				>
					{isTable ? "Show as a line" : "Show as a table"}
				</Button>
			</div>
		</>
	);
}

/** Does one figure get better? The chosen days, by week or by month. */
export function FigureOverTime({
	overTime,
}: {
	overTime: PerformanceInsights["overTime"];
}) {
	const [figure, setFigure] = useState<TimeFigure>(TimeFigure.WinRate);
	const [step, setStep] = useState<FigureStep>(FigureStep.Month);
	const rows = useRows(overTime[step], figure, step);
	return (
		<InsightSection
			title="One figure over time"
			detail="Closed trades of the chosen days, by the day a trade closed."
			actions={
				<div className="flex max-w-full flex-wrap gap-2">
					<div className="max-w-full overflow-x-auto [scrollbar-width:none]">
						<SegmentedControl<TimeFigure>
							label="Figure"
							options={FIGURES}
							value={figure}
							onChange={setFigure}
							className="w-max"
						/>
					</div>
					<SegmentedControl<FigureStep>
						label="One point for each"
						options={STEPS}
						value={step}
						onChange={setStep}
					/>
				</div>
			}
		>
			{rows.length > 0 && (
				<FigureLine rows={rows} figure={figure} step={step} />
			)}
			{rows.length === 0 &&
				(figure === TimeFigure.AverageR ? (
					<NoR />
				) : (
					<p className="text-sm text-muted-foreground">{EMPTY[figure]}</p>
				))}
		</InsightSection>
	);
}
