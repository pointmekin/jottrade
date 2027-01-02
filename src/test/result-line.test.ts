import { describe, expect, it } from "vitest";
import { AccountEntryKind } from "@/lib/account-entry";
import { summarizeScope } from "@/lib/analytics";
import {
	axisTicks,
	deepestDrop,
	journalDays,
	LineUnit,
	linePoints,
	pointAt,
} from "@/lib/result-line";
import { computeMaxDrawdown } from "@/lib/risk-metrics";
import { UTC_DAY } from "@/lib/trading-day";
import { insightTrade } from "./insight-trade-fixture";
import { closedTrade } from "./trade-fixtures";

const trade = (day: string, netPnl: number) =>
	closedTrade(`${day}T09:00:00Z`, `${day}T10:00:00Z`, netPnl);
const TRADES = [
	trade("2026-01-05", 100),
	trade("2026-01-07", -150),
	trade("2026-01-08", 30),
	trade("2026-01-12", 200),
];
const DEPOSIT = {
	occurredAt: new Date("2026-01-08T08:00:00Z"),
	amount: 1000,
	kind: AccountEntryKind.Deposit,
};
const summarize = (matching?: typeof TRADES) =>
	summarizeScope(
		{ trades: TRADES, cashFlows: [DEPOSIT] },
		matching,
		undefined,
		UTC_DAY,
	);

describe("the result line", () => {
	it("ends at the result, and has the deepest drop that Insights shows", () => {
		const { stats, resultCurve } = summarize();
		const points = linePoints(resultCurve, [], LineUnit.Money);
		expect(points.at(-1)?.value).toBe(stats.totalPnL);
		expect(deepestDrop(points)).toBe(150);
		expect(deepestDrop(points)).toBe(
			computeMaxDrawdown(resultCurve, null).dollars,
		);
		expect([points[0].x, points.at(-1)?.x]).toEqual([0, 1]);
	});

	it("follows the balance with deposits, but a deposit never hides a drop", () => {
		const { stats, equityCurve } = summarize();
		const points = linePoints(equityCurve, [], LineUnit.Balance);
		expect(points.at(-1)?.value).toBe(stats.totalBalance);
		expect(stats.totalBalance).toBe(1180);
		expect(deepestDrop(points)).toBe(150);
	});

	it("follows the filtered trades only, and the balance stays the account", () => {
		const { stats, resultCurve, equityCurve } = summarize([
			TRADES[0],
			TRADES[3],
		]);
		const points = linePoints(resultCurve, [], LineUnit.Money);
		expect(points.at(-1)?.value).toBe(300);
		expect(stats.totalPnL).toBe(300);
		expect(deepestDrop(points)).toBe(0);
		expect(equityCurve).toEqual(summarize().equityCurve);
	});

	it("adds the R and the notes to the day of the exit", () => {
		const days = journalDays(
			[
				{ ...insightTrade(2, "2026-01-05T10:00:00Z", 5, { r: 2 }), notes: "B" },
				{
					...insightTrade(1, "2026-01-05T09:00:00Z", 5, { r: 1 }),
					notes: " A ",
				},
				{ ...insightTrade(3, "2026-01-07T23:45:00Z", 5), notes: " " },
			].map((row) => ({ ...row, clock: UTC_DAY })),
		);
		expect(days).toEqual([
			{ day: "2026-01-05", r: 3, noteCount: 2, firstNote: "A" },
			{ day: "2026-01-08", r: 0, noteCount: 0, firstNote: null },
		]);
		const points = linePoints(summarize().resultCurve, days, LineUnit.R);
		expect(points.at(-1)?.value).toBe(3);
		expect(points.find(({ day }) => day === "2026-01-05")).toMatchObject({
			change: 3,
			firstNote: "A",
		});
	});

	it("finds the last step at or before the pointer", () => {
		const points = linePoints(summarize().resultCurve, [], LineUnit.Money);
		expect(pointAt(points, 0)).toBe(0);
		expect(pointAt(points, 1)).toBe(points.length - 1);
		const [, second] = points;
		expect(pointAt(points, second.x)).toBe(1);
		expect(pointAt(points, second.x - 0.001)).toBe(0);
	});

	it("marks the first day, then the first of each month that has room, and at most the limit", () => {
		const long = linePoints(
			summarizeScope(
				{
					trades: [trade("2026-01-15", 1), trade("2026-08-15", 1)],
					cashFlows: [],
				},
				undefined,
				undefined,
				UTC_DAY,
			).resultCurve,
			[],
			LineUnit.Money,
		);
		expect(axisTicks(long, 12).map(({ day }) => day)).toEqual([
			"2026-01-14",
			"2026-03-01",
			"2026-04-01",
			"2026-05-01",
			"2026-06-01",
			"2026-07-01",
			"2026-08-01",
		]);
		expect(axisTicks(long, 4)).toHaveLength(4);
		expect(axisTicks([], 4)).toEqual([]);
	});
});
