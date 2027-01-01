import { describe, expect, it } from "vitest";
import {
	type CalendarTradeRow,
	dayCurve,
	daySummaryLabel,
	defaultDay,
	groupTradesByDay,
	hasSplitPosition,
	monthColumns,
	monthDays,
	monthWeeks,
	ruleBreaksByDay,
	tintPercent,
	totalOfDays,
	tradesOfDays,
} from "@/lib/calendar-days";
import { scopeSearchSchema } from "@/lib/journal-search";
import { PeriodPreset } from "@/lib/period";
import { RiskRuleKind } from "@/lib/risk-rule-evaluation";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { outcomeOf } from "@/lib/trade-outcome";
import { UTC_DAY } from "@/lib/trading-day";

const september = {
	from: new Date("2026-09-01T00:00:00Z"),
	to: new Date("2026-10-01T00:00:00Z"),
};

function row(overrides: Partial<CalendarTradeRow>): CalendarTradeRow {
	return {
		id: 1,
		outcome: outcomeOf({ netPnl: overrides.netPnl ?? 100 }),
		portfolioId: 7,
		symbol: "EURUSD",
		side: TradeSide.Long,
		status: TradeStatus.Closed,
		netPnl: 100,
		entryDate: new Date("2026-09-10T09:00:00Z"),
		exitDate: new Date("2026-09-11T15:00:00Z"),
		...overrides,
	};
}

describe("groupTradesByDay", () => {
	it("puts a closed trade on its exit day with its P&L", () => {
		const days = groupTradesByDay([row({})], september, UTC_DAY);

		expect(Object.keys(days)).toEqual(["2026-09-11"]);
		expect(days["2026-09-11"]).toMatchObject({ netPnl: 100, tradeCount: 1 });
	});

	it("puts a closed trade without an exit date on its entry day with its P&L", () => {
		const days = groupTradesByDay(
			[row({ exitDate: null })],
			september,
			UTC_DAY,
		);

		expect(days["2026-09-10"]).toMatchObject({ netPnl: 100, tradeCount: 1 });
		expect(days["2026-09-10"].trades[0].netPnl).toBe(100);
	});

	it("puts an open trade on its entry day without P&L", () => {
		const days = groupTradesByDay(
			[row({ status: TradeStatus.Open, exitDate: null, netPnl: null })],
			september,
			UTC_DAY,
		);

		expect(days["2026-09-10"]).toMatchObject({ netPnl: 0, tradeCount: 1 });
		expect(days["2026-09-10"].trades[0].netPnl).toBeNull();
	});

	it("adds no P&L for a trade that is not closed, like the dashboard", () => {
		const days = groupTradesByDay(
			[row({ status: TradeStatus.Open, netPnl: 40 })],
			september,
			UTC_DAY,
		);

		expect(days["2026-09-10"]).toMatchObject({ netPnl: 0, tradeCount: 1 });
	});

	it("keeps a trade realized on the first instant of the next month out", () => {
		const days = groupTradesByDay(
			[
				row({ exitDate: new Date("2026-10-01T00:00:00Z") }),
				row({
					id: 2,
					exitDate: null,
					entryDate: new Date("2026-08-31T23:00:00Z"),
				}),
			],
			september,
			UTC_DAY,
		);

		expect(days).toEqual({});
	});

	it("uses the time zone for the day key", () => {
		const days = groupTradesByDay(
			[row({ exitDate: new Date("2026-09-11T23:30:00Z") })],
			september,
			{ timeZone: "Asia/Bangkok", dayEndsAt: 0 },
		);

		expect(Object.keys(days)).toEqual(["2026-09-12"]);
	});

	it("sums the P&L of closed trades on the same day", () => {
		const days = groupTradesByDay(
			[row({}), row({ id: 2, netPnl: -30 })],
			september,
			UTC_DAY,
		);

		expect(days["2026-09-11"]).toMatchObject({ netPnl: 70, tradeCount: 2 });
	});
});

const MONDAY = 1;
const SUNDAY = 0;
const septemberDays = monthDays(2026, 9);

/** Two exits: +60 on the 9th, then the close with -20 on the 10th. */
const split = row({
	id: 3,
	netPnl: 40,
	exitDate: new Date("2026-09-10T10:00:00Z"),
	realizations: [
		{ at: new Date("2026-09-09T12:00:00Z"), amount: 60 },
		{ at: new Date("2026-09-10T10:00:00Z"), amount: -20 },
	],
});

describe("the rows of a day", () => {
	it("marks the partial exit and the last exit, and wins by the whole trade", () => {
		const days = groupTradesByDay([split], september, UTC_DAY);

		expect(days["2026-09-09"].trades[0]).toMatchObject({ isPartialExit: true });
		expect(days["2026-09-10"].trades[0]).toMatchObject({
			isFinalExit: true,
			isWon: true,
			netPnl: -20,
		});
		expect(hasSplitPosition(days)).toBe(true);
		expect(daySummaryLabel(days["2026-09-09"])).toBe("1 partial exit");
		expect(daySummaryLabel(days["2026-09-10"])).toBe("1 trade, 1 won");
	});

	it("marks the last exit when the first exit is in another month", () => {
		const days = groupTradesByDay(
			[split],
			{ from: new Date("2026-09-10T00:00:00Z"), to: september.to },
			UTC_DAY,
		);
		expect(days["2026-09-10"].trades[0].isFinalExit).toBe(true);
	});

	it("does not mark a position that closed with two exits on one day", () => {
		const sameDay = row({
			netPnl: 30,
			exitDate: new Date("2026-09-10T10:00:00Z"),
			realizations: [
				{ at: new Date("2026-09-10T09:00:00Z"), amount: 10 },
				{ at: new Date("2026-09-10T10:00:00Z"), amount: 20 },
			],
		});
		const days = groupTradesByDay([sameDay], september, UTC_DAY);

		expect(hasSplitPosition(days)).toBe(false);
		expect(days["2026-09-10"].netPnl).toBe(30);
	});

	it("moves the line at each exit, in order of time", () => {
		const days = groupTradesByDay(
			[
				row({ id: 1, netPnl: -50, exitDate: new Date("2026-09-10T15:30:00Z") }),
				split,
			],
			september,
			UTC_DAY,
		);
		const minuteOf = (at: Date) => at.getUTCHours() * 60 + at.getUTCMinutes();

		expect(dayCurve(days["2026-09-10"], minuteOf)).toEqual([
			{ minute: 600, total: -20 },
			{ minute: 930, total: -70 },
		]);
	});
});

describe("the month", () => {
	const weeksOf = (weekStartsOn: number, hasWeekend: boolean) =>
		monthWeeks(2026, 9, weekStartsOn, monthColumns(weekStartsOn, hasWeekend));

	it("starts the week on the day of the review settings", () => {
		expect(monthColumns(MONDAY, true)).toEqual([1, 2, 3, 4, 5, 6, 0]);
		expect(monthColumns(SUNDAY, true)).toEqual([0, 1, 2, 3, 4, 5, 6]);
		// 1 September 2026 is a Tuesday, and the 6th is a Sunday.
		expect(weeksOf(MONDAY, true)[0].cells).toEqual([
			null,
			...septemberDays.slice(0, 6),
		]);
		expect(weeksOf(SUNDAY, true)[0].cells).toEqual([
			null,
			null,
			...septemberDays.slice(0, 5),
		]);
		expect(weeksOf(SUNDAY, true)[1].days[0]).toBe("2026-09-06");
	});

	it("leaves out Saturday and Sunday without weekend trades", () => {
		expect(monthColumns(MONDAY, false)).toEqual([1, 2, 3, 4, 5]);
		expect(monthColumns(SUNDAY, false)).toEqual([1, 2, 3, 4, 5]);
		// August 2026 starts on a Saturday, so its first week has no column to show.
		const august = monthWeeks(2026, 8, MONDAY, monthColumns(MONDAY, false));
		expect(august[0].cells[0]).toBe("2026-08-03");
	});

	it.each([
		[MONDAY, true],
		[SUNDAY, true],
	])("has each day once, with weeks from day %i", (weekStartsOn, weekend) => {
		const weeks = weeksOf(weekStartsOn, weekend);
		expect(weeks.flatMap((week) => week.days)).toEqual(septemberDays);
		expect(
			weeks.flatMap((week) => week.cells).filter((day) => day !== null),
		).toEqual(septemberDays);
	});

	it("adds the days to week totals and the week totals to the month", () => {
		const data = groupTradesByDay(
			[
				row({}),
				row({ id: 2, netPnl: -30, exitDate: new Date("2026-09-15T10:00:00Z") }),
				split,
				row({ id: 4, status: TradeStatus.Open, netPnl: null, exitDate: null }),
			],
			september,
			UTC_DAY,
		);
		const totals = weeksOf(MONDAY, true).map((week) =>
			totalOfDays(data, week.days),
		);

		expect(totals.map((total) => total.netPnl)).toEqual([0, 140, -30, 0, 0]);
		expect(totalOfDays(data, septemberDays)).toEqual({
			netPnl: 110,
			resultDays: 4,
		});
	});

	it("opens on the last day with trades, else today, else the first day", () => {
		const data = groupTradesByDay([row({})], september, UTC_DAY);

		expect(defaultDay(data, septemberDays, "2026-09-20")).toBe("2026-09-11");
		expect(defaultDay({}, septemberDays, "2026-09-20")).toBe("2026-09-20");
		expect(defaultDay({}, septemberDays, "2026-12-25")).toBe("2026-09-01");
	});
});

describe("tintPercent", () => {
	it("goes from 5% to 18% with the size of the result", () => {
		expect(tintPercent(500, 500)).toBe(18);
		expect(tintPercent(-500, 500)).toBe(18);
		expect(tintPercent(1, 500)).toBe(5);
		expect(tintPercent(-250, 500)).toBeGreaterThan(5);
		expect(tintPercent(-250, 500)).toBeLessThan(18);
		expect(tintPercent(0, 0)).toBe(5);
	});
});

describe("ruleBreaksByDay", () => {
	it("puts a break on the calendar day of its time zone", () => {
		const violation = {
			kind: RiskRuleKind.DailyTradeCount,
			at: "2026-09-10T20:00:00.000Z",
			dayKey: "2026-09-10",
			tradeId: null,
			version: 1,
			timezone: "UTC",
			dayEndsAt: 0,
			limit: 3,
			actual: 4,
			sourceTradeIds: [9],
			imported: false,
		};
		expect(ruleBreaksByDay([violation], UTC_DAY, 7)).toEqual({
			"2026-09-10": [
				{
					version: violation.version,
					dayKey: "2026-09-10",
					kind: "daily_trade_count",
					limit: 3,
					actual: 4,
					tradeId: null,
					portfolioId: 7,
				},
			],
		});
		expect(
			Object.keys(
				ruleBreaksByDay(
					[violation],
					{
						timeZone: "Asia/Bangkok",
						dayEndsAt: 0,
					},
					7,
				),
			),
		).toEqual(["2026-09-11"]);
	});

	it("keeps two days of one old version apart when they are now one day", () => {
		const daily = (at: string, dayKey: string) => ({
			kind: RiskRuleKind.DailyLoss,
			at,
			dayKey,
			tradeId: null,
			version: 1,
			timezone: "Asia/Bangkok",
			dayEndsAt: 0,
			limit: 100,
			actual: 120,
			sourceTradeIds: [9],
			imported: false,
		});
		const days = ruleBreaksByDay(
			[
				daily("2026-03-10T16:00:00.000Z", "2026-03-10"),
				daily("2026-03-10T19:00:00.000Z", "2026-03-11"),
			],
			{ timeZone: "Asia/Bangkok", dayEndsAt: 5 },
			7,
		);
		expect(Object.keys(days)).toEqual(["2026-03-10"]);
		expect(days["2026-03-10"].map((item) => item.dayKey)).toEqual([
			"2026-03-10",
			"2026-03-11",
		]);
	});
});

describe("tradesOfDays", () => {
	it("keeps the filters, sets the days and drops the params of the calendar", () => {
		const search = {
			...scopeSearchSchema.parse({ symbol: "SPY", tags: "1,2" }),
			year: 2026,
			month: 9,
			day: "2026-09-10",
		};
		expect(tradesOfDays(search, "2026-09-07", "2026-09-13")).toEqual({
			symbol: "SPY",
			tags: "1,2",
			period: PeriodPreset.Custom,
			dateFrom: "2026-09-07",
			dateTo: "2026-09-13",
		});
	});
});
