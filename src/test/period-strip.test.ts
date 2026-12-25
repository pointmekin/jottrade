import { describe, expect, it } from "vitest";
import { PeriodPreset } from "@/lib/period";
import {
	dayAt,
	dayLabel,
	dragRange,
	hasWholeDays,
	heldRequest,
	monthRange,
	monthTicks,
	rangeLabel,
	rangePosition,
	StripUnit,
	selectedDays,
	shiftRange,
	stripDays,
	stripRequest,
	summarizeDays,
} from "@/lib/period-strip";
import { deviceClock } from "@/lib/trading-day";

const TODAY = "2026-12-24";
const CLOCK = deviceClock();
const SIX_MONTHS = { from: "2026-06-28", to: TODAY };
const days = (preset: PeriodPreset, from?: string, to?: string) =>
	selectedDays({ preset, from, to }, TODAY, CLOCK);

describe("the chosen days", () => {
	it.each([
		[PeriodPreset.Last7Days, "2026-12-18", TODAY],
		[PeriodPreset.Last30Days, "2026-11-25", TODAY],
		[PeriodPreset.Last90Days, "2026-09-26", TODAY],
		[PeriodPreset.Last180Days, "2026-06-28", TODAY],
		[PeriodPreset.ThisMonth, "2026-12-01", TODAY],
		[PeriodPreset.LastMonth, "2026-11-01", "2026-11-30"],
		[PeriodPreset.YearToDate, "2026-01-01", TODAY],
		[PeriodPreset.LastYear, "2025-01-01", "2025-12-31"],
		[PeriodPreset.All, undefined, TODAY],
	])("maps %s to its days", (preset, from, to) => {
		expect(days(preset)).toEqual({ from, to });
	});

	it("reads custom dates, also with one open end", () => {
		expect(days(PeriodPreset.Custom, "2026-02-01", "2026-02-03")).toEqual({
			from: "2026-02-01",
			to: "2026-02-03",
		});
		expect(days(PeriodPreset.Custom, "2026-02-01")).toEqual({
			from: "2026-02-01",
			to: TODAY,
		});
		expect(days(PeriodPreset.Custom, undefined, "2026-02-03")).toEqual({
			from: undefined,
			to: "2026-02-03",
		});
	});

	it("knows a period that cuts a day", () => {
		const custom = (from: string, to: string) =>
			hasWholeDays({ preset: PeriodPreset.Custom, from, to }, CLOCK);
		expect(custom("2026-02-01", "2026-02-03")).toBe(true);
		expect(custom("2026-02-01T04:30:00.000Z", "2026-02-03")).toBe(false);
		expect(hasWholeDays({ preset: PeriodPreset.All }, CLOCK)).toBe(true);
	});
});

describe("the days on the strip", () => {
	it("shows the last six months for a period inside them", () => {
		expect(stripRequest(days(PeriodPreset.Last7Days), TODAY)).toEqual(
			SIX_MONTHS,
		);
		expect(stripRequest(days(PeriodPreset.Last180Days), TODAY)).toEqual(
			SIX_MONTHS,
		);
	});

	it("shows a period that starts earlier, with at least six months", () => {
		expect(stripRequest(days(PeriodPreset.LastYear), TODAY)).toEqual({
			from: "2025-01-01",
			to: "2025-12-31",
		});
		expect(
			stripRequest({ from: "2026-02-01", to: "2026-02-28" }, TODAY),
		).toEqual({ from: "2025-09-02", to: "2026-02-28" });
	});

	it("starts all time at the first trade", () => {
		const request = stripRequest(days(PeriodPreset.All), TODAY);
		const result = { tradeCount: 1, netPnl: 5 };
		expect(request.from).toBeUndefined();
		expect(
			stripDays(request, { "2026-03-02": result, "2025-04-09": result }),
		).toEqual({ from: "2025-04-09", to: TODAY });
		expect(stripDays(request, {})).toEqual(SIX_MONTHS);
	});

	it("keeps its days after a drag inside them, and lets go outside", () => {
		const held = { to: TODAY };
		const inside = { from: "2025-05-01", to: "2025-06-01" };
		expect(heldRequest(held, inside, TODAY)).toBe(held);
		expect(heldRequest(SIX_MONTHS, inside, TODAY)).toEqual({
			from: "2024-12-04",
			to: "2025-06-01",
		});
	});
});

describe("drag and keys", () => {
	const ten = { from: "2026-12-01", to: "2026-12-10" };

	it("finds the day under a point and stops at the edges", () => {
		expect(dayAt(0, ten)).toBe("2026-12-01");
		expect(dayAt(0.55, ten)).toBe("2026-12-06");
		expect(dayAt(1, ten)).toBe("2026-12-10");
		expect(dayAt(-3, ten)).toBe("2026-12-01");
		expect(dayAt(4, ten)).toBe("2026-12-10");
	});

	it("puts a day back at the point it came from", () => {
		const range = { from: "2026-12-03", to: "2026-12-04" };
		expect(rangePosition(range, ten)).toEqual({ start: 0.2, end: 0.4 });
	});

	it("accepts a drag in both directions", () => {
		const range = { from: "2026-12-03", to: "2026-12-08" };
		const drag = (a: string, b: string) =>
			dragRange(a, b, StripUnit.Day, TODAY);
		expect(drag("2026-12-03", "2026-12-08")).toEqual(range);
		expect(drag("2026-12-08", "2026-12-03")).toEqual(range);
	});

	it("chooses the whole month on Calendar, up to today", () => {
		const month = (day: string) => dragRange("", day, StripUnit.Month, TODAY);
		expect(month("2026-11-09")).toEqual({
			from: "2026-11-01",
			to: "2026-11-30",
		});
		expect(month("2026-12-02")).toEqual({ from: "2026-12-01", to: TODAY });
		expect(monthRange(2027, 1, TODAY)).toEqual({
			from: "2027-01-01",
			to: "2027-01-31",
		});
	});

	it("moves by days, keeps the length and stops at the last day", () => {
		const range = { from: "2026-12-10", to: "2026-12-20" };
		const move = (steps: number) =>
			shiftRange(range, steps, StripUnit.Day, TODAY, TODAY);
		expect(move(-1)).toEqual({ from: "2026-12-09", to: "2026-12-19" });
		expect(move(-5)).toEqual({ from: "2026-12-05", to: "2026-12-15" });
		expect(move(5)).toEqual({ from: "2026-12-14", to: TODAY });
	});

	it("moves by months on Calendar, over a new year and not after this month", () => {
		const january = { from: "2026-01-01", to: "2026-01-31" };
		const december = { from: "2026-12-01", to: TODAY };
		const move = (range: typeof january, steps: number) =>
			shiftRange(range, steps, StripUnit.Month, TODAY, TODAY);
		expect(move(january, -1)).toEqual({
			from: "2025-12-01",
			to: "2025-12-31",
		});
		expect(move(december, 1)).toEqual(december);
	});
});

describe("labels", () => {
	it("names the year only when it is not this year", () => {
		expect(dayLabel("2026-12-13", TODAY)).toBe("Dec 13");
		expect(dayLabel("2025-12-13", TODAY)).toBe("Dec 13, 2025");
		const label = (from: string, to: string) => rangeLabel({ from, to }, TODAY);
		expect(label("2026-10-01", TODAY)).toBe("Oct 1 – Dec 24");
		expect(label("2025-01-01", "2025-12-31")).toBe("Jan 1 – Dec 31, 2025");
		expect(label("2025-11-03", "2026-02-01")).toBe("Nov 3, 2025 – Feb 1, 2026");
		expect(label(TODAY, TODAY)).toBe("Dec 24");
	});

	it("puts at most six months under the strip, with the year on a long strip", () => {
		expect(monthTicks(SIX_MONTHS).map(({ label }) => label)).toEqual([
			"Jul",
			"Aug",
			"Sep",
			"Oct",
			"Nov",
			"Dec",
		]);
		const long = monthTicks({ from: "2024-01-01", to: TODAY });
		expect(long.length).toBeLessThanOrEqual(6);
		expect(long[0].label).toBe("Jan 2024");
	});
});

it("adds the trades and the result of the chosen days only", () => {
	const results = {
		"2026-12-01": { tradeCount: 2, netPnl: 10 },
		"2026-12-02": { tradeCount: 1, netPnl: null },
		"2026-12-03": { tradeCount: 0, netPnl: -4 },
		"2026-12-04": { tradeCount: 5, netPnl: 99 },
	};
	expect(
		summarizeDays(results, { from: "2026-12-01", to: "2026-12-03" }),
	).toEqual({ trades: 3, netPnl: 6 });
});
