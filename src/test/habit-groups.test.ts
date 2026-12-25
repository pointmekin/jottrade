import { describe, expect, it } from "vitest";
import {
	dayOrderGroups,
	HabitGroup,
	resultWithout,
	sequenceGroups,
	waitGroups,
} from "@/lib/insights";
import { TradeStatus } from "@/lib/trade";
import { UTC_DAY } from "@/lib/trading-day";
import { insightTrade as trade } from "./insight-trade-fixture";

const DAY = "2026-03-02";
const at = (time: string) => `${DAY}T${time}:00Z`;

describe("sequenceGroups", () => {
	it("puts the first entry after a win or a loss in its group", () => {
		const group = sequenceGroups([
			trade(1, at("08:00"), -10),
			trade(2, at("09:00"), 20),
			trade(3, at("10:00"), 5),
			trade(4, at("10:10"), 5),
		]);
		expect([1, 2, 3, 4].map(group)).toEqual([
			HabitGroup.AfterOther,
			HabitGroup.AfterLoss,
			HabitGroup.AfterWin,
			HabitGroup.AfterOther,
		]);
	});

	it("counts a trade that follows both a win and a loss as after a loss", () => {
		const group = sequenceGroups([
			trade(1, at("08:00"), -10),
			trade(2, at("08:05"), 20),
			trade(3, at("09:00"), 5),
		]);
		expect(group(3)).toBe(HabitGroup.AfterLoss);
	});

	it("counts a partial exit only when the position closes, and a breakeven trade as neither", () => {
		const partlyClosed = trade(1, at("08:00"), -10, {
			status: TradeStatus.Open,
			exitDate: null,
			realizations: [{ at: new Date(at("08:10")), amount: -10 }],
		} as never);
		const group = sequenceGroups([
			partlyClosed,
			trade(2, at("09:00"), 0),
			trade(3, at("10:00"), 5),
		]);
		expect(group(2)).toBe(HabitGroup.AfterOther);
		expect(group(3)).toBe(HabitGroup.AfterOther);
	});
});

describe("dayOrderGroups", () => {
	it("numbers the entries of a day, also the open ones, and leaves out pending orders", () => {
		const group = dayOrderGroups(
			[
				trade(1, at("08:00"), 5, { status: TradeStatus.Open }),
				trade(2, at("08:30"), 5, { status: TradeStatus.Pending }),
				trade(3, at("09:00"), 5),
				trade(4, at("10:00"), 5),
				trade(5, at("11:00"), 5),
				trade(6, at("12:00"), 5),
				trade(7, at("13:00"), 5),
			],
			UTC_DAY,
		);
		expect(group(2)).toBeUndefined();
		expect([1, 3, 4, 5, 6, 7].map(group)).toEqual([
			HabitGroup.DayFirst,
			HabitGroup.DaySecond,
			HabitGroup.DayThird,
			HabitGroup.DayFourth,
			HabitGroup.DayLater,
			HabitGroup.DayLater,
		]);
	});

	it("starts the day at midnight in the timezone", () => {
		const trades = [
			trade(1, "2026-03-02T16:00:00Z", 5),
			trade(2, "2026-03-02T18:00:00Z", 5),
		];
		expect(dayOrderGroups(trades, UTC_DAY)(2)).toBe(HabitGroup.DaySecond);
		expect(
			dayOrderGroups(trades, { timeZone: "Asia/Bangkok", dayEndsAt: 0 })(2),
		).toBe(HabitGroup.DayFirst);
	});
});

describe("waitGroups", () => {
	it.each([
		["08:30:01", HabitGroup.WaitUnder15],
		["08:44:59", HabitGroup.WaitUnder15],
		["08:45:00", HabitGroup.WaitUnder60],
		["09:30:00", HabitGroup.WaitUnder240],
		["12:30:00", HabitGroup.WaitLonger],
	])("puts an entry at %s after a loss at 08:30 in %s", (time, expected) => {
		const group = waitGroups([
			trade(1, at("08:00"), -10),
			trade(2, `${DAY}T${time}Z`, 5),
		]);
		expect(group(2)).toBe(expected);
		expect(group(1)).toBeUndefined();
	});

	it("measures from the latest of two losses", () => {
		const group = waitGroups([
			trade(1, at("08:00"), -10),
			trade(2, at("08:10"), -10),
			trade(3, at("08:50"), 5),
		]);
		expect(group(3)).toBe(HabitGroup.WaitUnder15);
	});
});

describe("resultWithout", () => {
	const trades = [
		{ day: "2026-03-03", netPnl: -50, habits: ["a", "b"] },
		{ day: "2026-03-02", netPnl: 100, habits: [] },
		{ day: "2026-03-03", netPnl: 20, habits: ["b"] },
	];

	it("leaves out a trade once when it has two of the habits", () => {
		expect(resultWithout(trades, ["a", "b"])).toEqual({
			points: [
				{ day: "2026-03-02", actual: 100, without: 100 },
				{ day: "2026-03-03", actual: 70, without: 100 },
			],
			skipped: 2,
			actual: 70,
			without: 100,
		});
	});

	it("gives the same line with no habit", () => {
		expect(resultWithout(trades, [])).toMatchObject({
			skipped: 0,
			actual: 70,
			without: 70,
		});
		expect(resultWithout([], ["a"])).toEqual({
			points: [],
			skipped: 0,
			actual: 0,
			without: 0,
		});
	});
});
