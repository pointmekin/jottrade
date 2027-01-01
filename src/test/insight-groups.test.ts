import { describe, expect, it } from "vitest";
import {
	bestTrades,
	insightGroups,
	latestTrades,
	longestStreaks,
	sessionWeekdayCells,
	spreadOfR,
	worstTrades,
} from "@/lib/insight-groups";
import {
	DEFAULT_SESSIONS,
	DefaultSession,
	sessionOf,
} from "@/lib/trading-session";
import { insightTrade as trade } from "./insight-trade-fixture";

describe("insightGroups", () => {
	it("averages R over the trades that have one, and the money over all", () => {
		const [group] = insightGroups(
			[
				trade(1, "2026-03-02T08:00:00Z", 100, { r: 2 }),
				trade(2, "2026-03-02T09:00:00Z", -40, { r: -1 }),
				trade(3, "2026-03-02T10:00:00Z", 30),
			],
			() => "a",
			() => "Group A",
		);
		expect(group).toMatchObject({
			key: "a",
			name: "Group A",
			count: 3,
			totalPnl: 90,
			avgPnl: 30,
			avgR: 0.5,
		});
	});

	it("gives no average R when no trade has one", () => {
		const [group] = insightGroups(
			[trade(1, "2026-03-02T08:00:00Z", 100)],
			() => "a",
			(key) => key,
		);
		expect(group.avgR).toBeNull();
	});
});

describe("sessionWeekdayCells", () => {
	it("takes the session from the entry on the clock of its city and the weekday from the close in the timezone", () => {
		const cells = sessionWeekdayCells(
			[
				trade(1, "2026-03-02T06:59:00Z", 10, { r: 1 }),
				trade(2, "2026-03-02T17:00:00Z", 10, { r: 3 }),
			].map((row) => ({
				...row,
				clock: { timeZone: "Asia/Bangkok", dayEndsAt: 0 },
			})),
			({ entryDate }) => sessionOf(DEFAULT_SESSIONS, entryDate),
		);
		expect(cells).toEqual([
			{ session: DefaultSession.Asia, weekday: 1, count: 1, avgR: 1 },
			{ session: DefaultSession.NewYork, weekday: 2, count: 1, avgR: 3 },
		]);
	});
});

describe("spreadOfR", () => {
	const countAt = (r: number, values: (number | null)[]) =>
		spreadOfR(values.map((value) => ({ r: value }))).find((bar) => bar.r === r)
			?.count;

	it("puts everything beyond the ends in the first and the last bar", () => {
		expect(countAt(-2, [-9, -2.1, -1.9])).toBe(3);
		expect(countAt(4, [3.8, 12])).toBe(2);
	});

	it("leaves out trades with no R, and counts zero", () => {
		const bars = spreadOfR([{ r: null }, { r: 0 }, { r: -0.1 }]);
		expect(bars).toHaveLength(13);
		expect(bars.reduce((sum, bar) => sum + bar.count, 0)).toBe(2);
		expect(countAt(0, [0, -0.1])).toBe(2);
	});
});

describe("lists of trades", () => {
	const trades = [
		trade(1, "2026-03-02T08:00:00Z", 10),
		trade(2, "2026-03-03T08:00:00Z", 30),
		trade(3, "2026-03-04T08:00:00Z", 0),
		trade(4, "2026-03-05T08:00:00Z", -5),
		trade(5, "2026-03-06T08:00:00Z", -20),
		trade(6, "2026-03-07T08:00:00Z", 10),
	];
	const ids = (list: { id: number }[]) => list.map(({ id }) => id);

	it("keeps losers out of the best trades and winners out of the worst", () => {
		expect(ids(bestTrades(trades, 5))).toEqual([2, 1, 6]);
		expect(ids(worstTrades(trades, 5))).toEqual([5, 4]);
	});

	it("lists the latest closes first", () => {
		expect(ids(latestTrades(trades, 2))).toEqual([6, 5]);
	});

	it("ends a streak at a breakeven trade", () => {
		expect(longestStreaks([...trades].reverse())).toEqual({
			wins: 2,
			losses: 2,
		});
		expect(
			longestStreaks([
				trade(1, "2026-03-02T08:00:00Z", 10),
				trade(2, "2026-03-03T08:00:00Z", 0),
				trade(3, "2026-03-04T08:00:00Z", 10),
			]),
		).toEqual({ wins: 1, losses: 0 });
	});
});
