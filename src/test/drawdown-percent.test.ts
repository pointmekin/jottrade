import { describe, expect, it } from "vitest";
import { type CashFlow, summarizeTrades } from "@/lib/analytics";
import { computeMaxDrawdown } from "@/lib/risk-metrics";
import { twoFallsText } from "@/lib/risk-text";
import { closedTrade } from "./trade-fixtures";

const closedOn = (day: string, netPnl: number) =>
	closedTrade(`${day}T08:00:00Z`, `${day}T09:00:00Z`, netPnl);
const depositOn = (day: string, amount: number): CashFlow => ({
	occurredAt: new Date(`${day}T01:00:00Z`),
	amount,
});
const drawdownOf = (
	trades: ReturnType<typeof closedOn>[],
	cashFlows: CashFlow[],
	from: string | null = null,
) => {
	const { equityCurve, firstDepositDay } = summarizeTrades(trades, cashFlows, {
		from: from ? new Date(`${from}T00:00:00Z`) : null,
		to: null,
	});
	return computeMaxDrawdown(equityCurve, firstDepositDay);
};

describe("two falls with the same percent", () => {
	it.each([
		{
			name: "100%",
			trades: [closedOn("2025-01-03", -100), closedOn("2025-01-07", -500)],
			flows: [depositOn("2025-01-02", 100), depositOn("2025-01-06", 500)],
			expected: { dollars: 600, percent: 100 },
		},
		{
			name: "10%",
			trades: [
				closedOn("2025-01-03", -100),
				closedOn("2025-01-06", 1100),
				closedOn("2025-01-07", -200),
			],
			flows: [depositOn("2025-01-02", 1000)],
			expected: { dollars: 200, percent: 10 },
		},
		{
			name: "10% with a rounding difference",
			trades: [
				closedOn("2025-01-03", -4.7),
				closedOn("2025-01-06", 98.7),
				closedOn("2025-01-07", -14.1),
			],
			flows: [depositOn("2025-01-02", 47)],
			expected: { dollars: 14.1, percent: 10 },
		},
	])(
		"names only the largest amount at $name",
		({ trades, flows, expected }) => {
			const drawdown = drawdownOf(trades, flows);
			expect(drawdown).toMatchObject(expected);
			expect(twoFallsText(drawdown, "2025-02-01")).toBeNull();
		},
	);
});

describe("an account without a recorded deposit", () => {
	it("does not read an opening balance of profits as recorded money", () => {
		const trades = [
			closedOn("2024-12-20", 10),
			closedOn("2025-01-03", -60),
			closedOn("2025-01-06", 20050),
			closedOn("2025-01-07", -1000),
		];
		for (const from of [null, "2025-01-01"])
			expect(drawdownOf(trades, [], from)).toMatchObject({
				dollars: 1000,
				percent: 5,
			});
	});

	it("uses the same rule for every period", () => {
		const trades = [
			closedOn("2024-12-20", 20000),
			closedOn("2025-01-03", -10000),
			closedOn("2025-01-06", 90000),
			closedOn("2025-01-07", -15000),
		];
		for (const from of [null, "2025-01-01"])
			expect(drawdownOf(trades, [], from)).toMatchObject({
				dollars: 15000,
				percent: 15,
			});
	});

	it("counts a deposit from before the period as recorded money", () => {
		const trades = [
			closedOn("2025-01-03", -500),
			closedOn("2025-01-06", 99500),
			closedOn("2025-01-07", -1000),
		];
		expect(
			drawdownOf(trades, [depositOn("2024-12-20", 1000)], "2025-01-01"),
		).toMatchObject({ dollars: 1000, percent: 50 });
	});
});
