import { describe, expect, it } from "vitest";
import { type HabitRow, habitRows, isFinding } from "@/lib/habit-finding";
import { insightTrade } from "./insight-trade-fixture";
import { falseFindings } from "./invented-traders";

type Side = { count: number; pnlOf: (index: number) => number };

const HOUR_MS = 60 * 60_000;
const START = Date.UTC(2026, 0, 5);
/** An average with 40 more and 40 less in turns, so the results have a spread. */
const around = (average: number) => (index: number) =>
	average + (index % 2 ? 40 : -40);

/** Spreads the trades of the group evenly between the others. */
function rowOf(group: Side, others: Side): HabitRow {
	const placed = [group, others].flatMap(({ count, pnlOf }, side) =>
		Array.from({ length: count }, (_, index) => ({
			at: (index + 0.5) / count,
			netPnl: pnlOf(index),
			isInGroup: side === 0,
		})),
	);
	const trades = placed
		.sort((a, b) => a.at - b.at)
		.map(({ netPnl, isInGroup }, index) => ({
			...insightTrade(
				index + 1,
				new Date(START + index * HOUR_MS).toISOString(),
				netPnl,
			),
			isInGroup,
		}));
	return habitRows(trades)("a", "A", (trade) => trade.isInGroup);
}

const others: Side = { count: 60, pnlOf: around(12) };

describe("habitRows", () => {
	it("finds a clear habit, and gives the average of the other trades", () => {
		const row = rowOf({ count: 34, pnlOf: around(-38) }, others);
		expect(row).toMatchObject({ count: 34, avgPnl: -38, othersAvg: 12 });
		expect(isFinding(row)).toBe(true);
	});

	it("needs 20 trades in the group and 20 outside it", () => {
		const habit = { count: 20, pnlOf: around(-90) };
		expect(isFinding(rowOf(habit, others))).toBe(true);
		expect(isFinding(rowOf({ ...habit, count: 19 }, others))).toBe(false);
		expect(isFinding(rowOf(habit, { ...others, count: 20 }))).toBe(true);
		expect(isFinding(rowOf(habit, { ...others, count: 19 }))).toBe(false);
	});

	it("is quiet when one trade makes the difference", () => {
		const usual = around(12);
		const many = { count: 220, pnlOf: usual };
		const oneLoss = (index: number) => (index === 7 ? -9000 : usual(index));
		expect(isFinding(rowOf({ count: 20, pnlOf: oneLoss }, many))).toBe(false);
		const oneWin = (index: number) => (index === 7 ? 9000 : -5);
		expect(
			isFinding(
				rowOf({ count: 220, pnlOf: () => -5 }, { count: 20, pnlOf: oneWin }),
			),
		).toBe(false);
	});

	it("is quiet about a group that made money, but less than the others", () => {
		expect(
			isFinding(
				rowOf(
					{ count: 30, pnlOf: around(5) },
					{ count: 60, pnlOf: around(200) },
				),
			),
		).toBe(false);
	});

	it("is quiet about a losing group that is like the others", () => {
		expect(
			isFinding(
				rowOf(
					{ count: 30, pnlOf: around(-22) },
					{ count: 60, pnlOf: around(-20) },
				),
			),
		).toBe(false);
	});

	it("is quiet when only one half of the period shows the difference", () => {
		const early = (index: number) => around(index < 15 ? -150 : 14)(index);
		expect(isFinding(rowOf({ count: 30, pnlOf: early }, others))).toBe(false);
	});

	it("has no finding without other trades", () => {
		const row = rowOf(
			{ count: 30, pnlOf: around(-50) },
			{ count: 0, pnlOf: around(0) },
		);
		expect(row.othersAvg).toBeNull();
	});
});

describe("traders with random results and no habit", () => {
	it.each([40, 100, 240])(
		"at most 1 in 10 gets a finding with %i trades",
		(count) => {
			const rate = falseFindings({ traders: 400, count, seed: 237 });
			expect(rate).toBeLessThanOrEqual(0.1);
		},
		20_000,
	);
});
