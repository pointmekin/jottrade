import { describe, expect, it } from "vitest";
import { addTodays, limitLines, todayResult } from "@/lib/group-today";
import type { HomeToday } from "@/lib/home-today";
import { RuleOutcome } from "@/lib/risk-rule-evaluation";

const NOW = Date.parse("2026-12-10T12:00:00Z");

function today(result: number, extra: Partial<HomeToday> = {}): HomeToday {
	return {
		dayKey: "2026-12-10",
		timezone: "UTC",
		dayEndsAt: 0,
		closed: { result, missingCount: 0 },
		open: { result: 0, count: 0, pricedCount: 0, readAt: null },
		rules: null,
		savedRules: null,
		overall: null,
		...extra,
	};
}

const rulesWith = (limit: number, actual: number): Partial<HomeToday> => ({
	rules: {
		version: 1,
		timezone: "UTC",
		dayEndsAt: 0,
		dayKey: "2026-12-10",
		dailyLoss: {
			limit,
			actual,
			outcome: actual >= limit ? RuleOutcome.Violated : RuleOutcome.Pass,
		} as never,
		trades: null,
		cooldown: null,
	},
});

describe("today of all accounts", () => {
	it("adds the results in cents and keeps the oldest price", () => {
		const open = { count: 1, pricedCount: 1 };
		const total = addTodays([
			{
				name: "A",
				today: today(0.1, {
					open: { ...open, result: 5, readAt: "2026-12-10T11:00:00Z" },
				}),
			},
			{
				name: "B",
				today: today(0.2, {
					open: { ...open, result: 1, readAt: "2026-12-10T10:00:00Z" },
				}),
			},
		]);
		expect(total.closed.result).toBe(0.3);
		expect(todayResult(total)).toBe(6.3);
		expect(total.open).toMatchObject({
			count: 2,
			readAt: "2026-12-10T10:00:00Z",
		});
	});

	it("names only the accounts at a limit or near it", () => {
		expect(
			limitLines(
				[
					{ name: "Far", today: today(0, rulesWith(100, 20)) },
					{ name: "Near", today: today(0, rulesWith(100, 80)) },
					{ name: "Reached", today: today(0, rulesWith(100, 120)) },
					{ name: "Free", today: today(-500) },
				],
				"USD",
				NOW,
			),
		).toEqual([
			"Near: $20.00 left before its daily limit.",
			"Reached: Daily loss limit reached.",
		]);
	});
});
