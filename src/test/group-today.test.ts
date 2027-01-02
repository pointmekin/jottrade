import { describe, expect, it } from "vitest";
import { formatMoney } from "@/lib/currency";
import { addTodays, limitLines, todayResult } from "@/lib/group-today";
import type { HomeToday } from "@/lib/home-today";
import { RuleOutcome } from "@/lib/risk-rule-evaluation";

const NOW = Date.parse("2026-12-10T12:00:00Z");

function today(result: number, extra: Partial<HomeToday> = {}): HomeToday {
	return {
		dayKey: "2026-12-10",
		timezone: "UTC",
		dayEndsAt: 0,
		closed: { result, missingCount: 0, count: 1 },
		open: { result: 0, count: 0, pricedCount: 0, readAt: null },
		rules: null,
		savedRules: null,
		overall: null,
		...extra,
	};
}

const rulesWith = (
	limit: number,
	actual: number,
	outcome: RuleOutcome = actual >= limit
		? RuleOutcome.Violated
		: RuleOutcome.Pass,
): Partial<HomeToday> => ({
	rules: {
		version: 1,
		timezone: "UTC",
		dayEndsAt: 0,
		dayKey: "2026-12-10",
		dailyLoss: {
			limit,
			actual,
			outcome,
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
				id: 1,
				name: "A",
				today: today(0.1, {
					open: { ...open, result: 5, readAt: "2026-12-10T11:00:00Z" },
				}),
			},
			{
				id: 2,
				name: "B",
				today: today(0.2, {
					open: { ...open, result: 1, readAt: "2026-12-10T10:00:00Z" },
				}),
			},
		]);
		expect({
			closed: total.closed.result,
			all: todayResult(total),
		}).toEqual({ closed: 0.3, all: 6.3 });
		expect(total.open).toMatchObject({
			count: 2,
			readAt: "2026-12-10T10:00:00Z",
		});
	});

	it("gives no amount when the result of today is not known", () => {
		const unknown = rulesWith(100, 80, RuleOutcome.Unknown);
		expect(
			limitLines(
				[{ id: 1, name: "Prop", today: today(0, unknown) }],
				"USD",
				NOW,
				formatMoney,
			),
		).toEqual([]);
	});

	it("names only the accounts at a limit or near it", () => {
		expect(
			limitLines(
				[
					{ id: 1, name: "Far", today: today(0, rulesWith(100, 20)) },
					{ id: 2, name: "Near", today: today(0, rulesWith(100, 80)) },
					{ id: 3, name: "Reached", today: today(0, rulesWith(100, 120)) },
					{ id: 4, name: "Free", today: today(-500) },
				],
				"USD",
				NOW,
				formatMoney,
			),
		).toEqual([
			{ id: 2, text: "Near: $20.00 left before its daily limit." },
			{ id: 3, text: "Reached: Daily loss limit reached." },
		]);
	});
});
