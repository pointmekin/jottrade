import { countResults, realizedAt } from "./analytics";
import { previousDayKey } from "./date";
import { groupBy } from "./group-by";
import { summarizeGroup } from "./group-summary";
import { averageR, type InsightTrade } from "./insight-groups";
import { lastDayOfMonth } from "./monthly-results";
import { type PeriodSelection, periodDays } from "./period";
import { ReviewKind } from "./review";
import { reviewPeriod } from "./review-period";
import { type DayClock, tradingDay, type WithClock } from "./trading-day";

export const FigureStep = { Week: "week", Month: "month" } as const;
export type FigureStep = (typeof FigureStep)[keyof typeof FigureStep];

export const TimeFigure = {
	WinRate: "winRate",
	ProfitFactor: "profitFactor",
	AverageR: "averageR",
	AverageTrade: "averageTrade",
} as const;
export type TimeFigure = (typeof TimeFigure)[keyof typeof TimeFigure];

/** The closed trades of one week or one month of the period. */
export type FigurePoint = {
	/** The first and the last trading day of the whole week or month. */
	from: string;
	to: string;
	count: number;
	withR: number;
} & Record<TimeFigure, number | null>;

function stepDays(day: string, step: FigureStep, weekStartsOn: number) {
	if (step === FigureStep.Month) {
		const month = day.slice(0, 7);
		return { from: `${month}-01`, to: lastDayOfMonth(month) };
	}
	const week = reviewPeriod(day, ReviewKind.Weekly, weekStartsOn);
	return {
		from: week.periodStart,
		to: previousDayKey(week.periodEndExclusive),
	};
}

/** One point for each week or month with a closed trade, by the trading day of the close. */
export function figurePoints(
	closed: (InsightTrade & WithClock)[],
	step: FigureStep,
	weekStartsOn: number,
): FigurePoint[] {
	const byStart = groupBy(
		closed,
		(trade) =>
			stepDays(tradingDay(realizedAt(trade), trade.clock), step, weekStartsOn)
				.from,
	);
	return [...byStart]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([start, trades]) => {
			const { winRate, profitFactor } = countResults(trades);
			return {
				...stepDays(start, step, weekStartsOn),
				count: trades.length,
				withR: trades.filter(({ r }) => r !== null).length,
				winRate,
				profitFactor,
				averageR: averageR(trades),
				averageTrade: summarizeGroup(trades).avgPnl,
			};
		});
}

/** How many trades a figure of a point comes from. */
export const countOf = (point: FigurePoint, figure: TimeFigure) =>
	figure === TimeFigure.AverageR ? point.withR : point.count;

/** One value of the line, with its place from 0 to 1 on the time axis. */
export type PlottedPoint = FigurePoint & {
	value: number;
	x: number;
	/** The week or the month before it also has a value, so a line joins the two. */
	followsPrevious: boolean;
};

/** The points that have the figure. A week or a month without it leaves a gap. */
export function plottedPoints(
	points: FigurePoint[],
	figure: TimeFigure,
): PlottedPoint[] {
	const first = points.at(0);
	const last = points.at(-1);
	if (!first || !last) return [];
	const start = Date.parse(first.from);
	const span = Date.parse(last.from) - start;
	const valued = points.filter((point) => point[figure] !== null);
	return valued.map((point, index) => ({
		...point,
		value: point[figure] as number,
		x: span ? (Date.parse(point.from) - start) / span : 0.5,
		followsPrevious: valued[index - 1]?.to === previousDayKey(point.from),
	}));
}

export function nearestPoint(points: { x: number }[], x: number) {
	const distances = points.map((point) => Math.abs(point.x - x));
	return distances.indexOf(Math.min(...distances));
}

/** The days of a point that are also in the chosen period, for its text and for its link to Trades. */
export function shownDays(
	{ from, to }: Pick<FigurePoint, "from" | "to">,
	period: PeriodSelection,
	clock: DayClock,
) {
	const chosen = periodDays(period, clock);
	const first = bound(chosen.from, clock);
	const last = bound(chosen.to, clock);
	const startsLater = first !== undefined && first.day >= from;
	const endsEarlier = last !== undefined && last.day <= to;
	return {
		from: startsLater ? first.day : from,
		to: endsEarlier ? last.day : to,
		// A link can hold an exact instant. Trades then needs the same instant.
		search: {
			from: startsLater ? first.value : from,
			to: endsEarlier ? last.value : to,
		},
	};
}

function bound(value: string | undefined, clock: DayClock) {
	if (!value) return undefined;
	const day = value.includes("T") ? tradingDay(new Date(value), clock) : value;
	return { value, day };
}

export const FIGURES: Record<TimeFigure, string> = {
	[TimeFigure.WinRate]: "Win rate",
	[TimeFigure.ProfitFactor]: "Profit factor",
	[TimeFigure.AverageR]: "Average R",
	[TimeFigure.AverageTrade]: "Average trade",
};

export const STEPS: Record<FigureStep, string> = {
	[FigureStep.Month]: "By month",
	[FigureStep.Week]: "By week",
};

export type FigureView = {
	figure: TimeFigure;
	step: FigureStep;
	isTable: boolean;
};

/** "Win rate by month". */
export const figureViewText = ({
	figure,
	step,
}: Pick<FigureView, "figure" | "step">) =>
	`${FIGURES[figure]} ${STEPS[step].toLowerCase()}`;
