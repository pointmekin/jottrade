import { Link, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { FigureMenu } from "@/components/insights/figure-menu";
import {
	FigurePlot,
	type FigurePlotPoint,
} from "@/components/insights/figure-plot";
import { InsightSection } from "@/components/insights/insight-section";
import { NoR } from "@/components/insights/no-r";
import { useCurrency } from "@/hooks/use-currency";
import { useDayClock } from "@/hooks/use-day-clock";
import { useMoney } from "@/hooks/use-money";
import { tradesOfDays } from "@/lib/calendar-days";
import {
	countOf,
	FIGURES,
	type FigurePoint,
	FigureStep,
	type FigureView,
	figureViewText,
	plottedPoints,
	shownDays,
	TimeFigure,
} from "@/lib/figure-over-time";
import {
	averageRText,
	FEW_TRADES,
	fewNote,
	isFew,
	winRateText,
} from "@/lib/insight-text";
import { type ScopeSearch, toSelection } from "@/lib/journal-search";
import { MONTH_NAMES, monthText } from "@/lib/month-text";
import { plural } from "@/lib/risk-rule-format";
import { TradeStatus } from "@/lib/trade";
import { cn } from "@/lib/utils";
import type { PerformanceInsights } from "@/server/getInsights";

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

type Row = FigurePlotPoint & {
	search: ScopeSearch;
	/** The trades that the figure of the row counts. */
	counted: number;
};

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
			counted: count,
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
						className={cn(
							"relative h-[35px] rounded-md hover:bg-hover pointer-coarse:h-11",
							row.isFew && "text-faint",
						)}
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
							{row.isFew && <span className="sr-only">{FEW_TRADES}</span>}
						</th>
						<td className="text-right tabular-nums">{row.count}</td>
						<td className="text-right tabular-nums">{row.valueText}</td>
					</tr>
				))}
			</tbody>
		</table>
	);
}

/** Only these two have a side of zero, so only they can be a gain or a loss. */
const isResult = (figure: TimeFigure) =>
	figure === TimeFigure.AverageR || figure === TimeFigure.AverageTrade;

function FigureLine({ rows, view }: { rows: Row[]; view: FigureView }) {
	const { figure, isTable } = view;
	const textOf = useFigureText(figure);
	const label = figureViewText(view);
	const note = fewNote(
		rows.map(({ counted }) => counted),
		isTable ? "row" : "point",
		isTable ? "a grey row" : "a hollow point",
	);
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
						hasSides={isResult(figure)}
					/>
				</div>
			)}
			{note && <p className="text-xs text-muted-foreground">{note}</p>}
		</>
	);
}

/** Does one figure get better? The chosen days, by week or by month. */
export function FigureOverTime({
	overTime,
}: {
	overTime: PerformanceInsights["overTime"];
}) {
	const [view, setView] = useState<FigureView>({
		figure: TimeFigure.WinRate,
		step: FigureStep.Month,
		isTable: false,
	});
	const { figure, step } = view;
	const rows = useRows(overTime[step], figure, step);
	return (
		<InsightSection
			title="Over time"
			actions={
				<FigureMenu
					view={view}
					onChange={(patch) => setView((prev) => ({ ...prev, ...patch }))}
				/>
			}
		>
			{rows.length > 0 && <FigureLine rows={rows} view={view} />}
			{rows.length === 0 &&
				(figure === TimeFigure.AverageR ? (
					<NoR />
				) : (
					<p className="text-sm text-muted-foreground">{EMPTY[figure]}</p>
				))}
		</InsightSection>
	);
}
