import { describe, expect, it } from "vitest";
import {
	countOf,
	FigureStep,
	figurePoints,
	nearestPoint,
	plottedPoints,
	shownDays,
	TimeFigure,
} from "@/lib/figure-over-time";
import { PeriodPreset } from "@/lib/period";
import { TradeOutcome } from "@/lib/trade-outcome";
import { type DayClock, UTC_DAY } from "@/lib/trading-day";
import { insightTrade } from "./insight-trade-fixture";

const { Breakeven } = TradeOutcome;

const trade = (
	id: number,
	day: string,
	netPnl: number,
	r: number | null = null,
	clock: DayClock = UTC_DAY,
) => ({ ...insightTrade(id, `${day}T10:00:00Z`, netPnl, { r }), clock });

// Jan 5 2026 is a Monday.
const TRADES = [
	trade(1, "2026-01-05", 30, 1),
	trade(2, "2026-01-06", -10, -0.5),
	trade(3, "2026-01-11", 20),
	trade(4, "2026-01-26", 5),
	trade(5, "2026-02-02", 0),
];

describe("figurePoints", () => {
	it("gives each month its figures", () => {
		expect(figurePoints(TRADES, FigureStep.Month, 1)).toMatchObject([
			{
				from: "2026-01-01",
				to: "2026-01-31",
				count: 4,
				withR: 2,
				winRate: 75,
				profitFactor: 5.5,
				averageR: 0.25,
				averageTrade: 11.25,
			},
			{
				from: "2026-02-01",
				to: "2026-02-28",
				count: 1,
				winRate: null,
				profitFactor: null,
				averageR: null,
				averageTrade: 0,
			},
		]);
	});

	it("takes a trade in the breakeven range out of the win rate only", () => {
		const inRange = { ...trade(6, "2026-01-07", -7), outcome: Breakeven };
		const [off] = figurePoints(
			[...TRADES.slice(0, 2), trade(6, "2026-01-07", -7)],
			FigureStep.Month,
			1,
		);
		const [on] = figurePoints(
			[...TRADES.slice(0, 2), inRange],
			FigureStep.Month,
			1,
		);
		expect(off.winRate).toBeCloseTo(33.33, 2);
		expect(on).toEqual({ ...off, winRate: 50 });
	});

	it.each([
		[1, ["2026-01-05", "2026-01-26", "2026-02-02"]],
		[0, ["2026-01-04", "2026-01-11", "2026-01-25", "2026-02-01"]],
	])("starts a week on weekday %d", (weekStartsOn, starts) => {
		const weeks = figurePoints(TRADES, FigureStep.Week, weekStartsOn);
		expect(weeks.map(({ from }) => from)).toEqual(starts);
	});

	it("uses the trading day of each account", () => {
		const late = trade(1, "2026-02-01", 5, null, {
			timeZone: "UTC",
			dayEndsAt: 11,
		});
		const [point] = figurePoints([late], FigureStep.Month, 1);
		expect(point.from).toBe("2026-01-01");
	});
});

describe("plottedPoints", () => {
	it("joins only weeks that follow each other", () => {
		const points = plottedPoints(
			figurePoints(TRADES, FigureStep.Week, 1),
			TimeFigure.AverageTrade,
		);
		expect(points.map(({ x }) => x)).toEqual([0, 0.75, 1]);
		expect(points.map((point) => point.followsPrevious)).toEqual([
			false,
			false,
			true,
		]);
	});

	it("leaves out a point without the figure, and centres a single one", () => {
		const months = figurePoints(TRADES, FigureStep.Month, 1);
		const points = plottedPoints(months, TimeFigure.AverageR);
		expect(points).toHaveLength(1);
		expect(countOf(points[0], TimeFigure.AverageR)).toBe(2);
		expect(plottedPoints(months.slice(0, 1), TimeFigure.WinRate)[0].x).toBe(
			0.5,
		);
	});

	it("finds the nearest point", () => {
		expect(nearestPoint([{ x: 0 }, { x: 0.5 }, { x: 1 }], 0.7)).toBe(1);
	});
});

describe("shownDays", () => {
	const january = { from: "2026-01-01", to: "2026-01-31" };
	const custom = (from?: string, to?: string) => ({
		preset: PeriodPreset.Custom,
		from,
		to,
	});

	it("cuts a month to the chosen days", () => {
		expect(
			shownDays(january, custom("2026-01-12", "2026-03-01"), UTC_DAY),
		).toMatchObject({ from: "2026-01-12", to: "2026-01-31" });
		expect(
			shownDays(january, { preset: PeriodPreset.All }, UTC_DAY),
		).toMatchObject(january);
	});

	it("keeps the exact instant of a link for Trades", () => {
		const { from, search } = shownDays(
			january,
			custom("2026-01-12T05:00:00.000Z"),
			UTC_DAY,
		);
		expect(from).toBe("2026-01-12");
		expect(search.from).toBe("2026-01-12T05:00:00.000Z");
	});
});
