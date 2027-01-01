import { describe, expect, it } from "vitest";
import { formatMoney } from "@/lib/currency";
import { summarizeGroup } from "@/lib/group-summary";
import { neededWinRateText } from "@/lib/insight-text";
import { ExecutionKind, positionTotals, replayPosition } from "@/lib/position";
import { computePayoffRatio } from "@/lib/risk-metrics";
import { TradeSide } from "@/lib/trade";
import {
	BreakevenUnit,
	breakevenNote,
	breakevenWithinSchema,
	outcomeOf,
	TradeOutcome,
} from "@/lib/trade-outcome";
import { counted } from "./trade-fixtures";

const { Win, Loss, Breakeven } = TradeOutcome;
const off = {
	breakevenWithin: null,
	breakevenUnit: BreakevenUnit.Amount,
	currency: "USD",
};
const within = (breakevenWithin: string, unit?: BreakevenUnit) => ({
	...off,
	breakevenWithin,
	breakevenUnit: unit ?? BreakevenUnit.Amount,
});

describe("win, loss or breakeven", () => {
	it("is the sign of the net result while the setting is off", () => {
		for (const [netPnl, outcome] of [
			["0.01", Win],
			["-7", Loss],
			["0", Breakeven],
			[null, Breakeven],
		] as const) {
			expect(outcomeOf({ netPnl, fees: "7" })).toBe(outcome);
			expect(outcomeOf({ netPnl, fees: "7" }, off)).toBe(outcome);
		}
	});

	it.each([
		// The edge is in the band, on both sides.
		["-2", "7", Breakeven],
		["-12", "7", Breakeven],
		["-1.99", "7", Loss],
		["-12.01", "7", Loss],
		["5", null, Breakeven],
		["5.01", null, Win],
		// 0.1 + 0.2 is above 0.3 in binary numbers.
		["4.7", "0.3", Breakeven],
	])(
		"reads a net of %s with fees of %s as %s within 5",
		(netPnl, fees, outcome) => {
			expect(outcomeOf({ netPnl, fees }, within("5"))).toBe(outcome);
		},
	);

	it("keeps the exact edge of a small band", () => {
		expect(outcomeOf({ netPnl: "0.1", fees: "0.2" }, within("0.3"))).toBe(
			Breakeven,
		);
	});

	it.each([
		["-0.05", "0.0456", "0"],
		["-1.24", "1.235", "0"],
		["3.77", "1.2345", "5"],
		["-6.24", "1.236", "5"],
	])(
		"keeps the edge when a net of %s is rounded and a fee of %s is not",
		(netPnl, fees, range) => {
			expect(outcomeOf({ netPnl, fees }, within(range))).toBe(Breakeven);
		},
	);

	it.each([
		{ fee: "1", exits: ["100", "100", "100"], range: "0" },
		{ fee: "2", exits: ["100", "100", "100"], range: "0" },
		{ fee: "1", exits: ["105", "100", "100"], range: "5" },
	])(
		"keeps the edge when each exit of a position is rounded: $exits, fee $fee",
		({ fee, exits, range }) => {
			const fill = (kind: ExecutionKind, price: string, hour: number) => ({
				kind,
				price,
				executedAt: new Date(Date.UTC(2026, 2, 2, hour)),
				quantity: kind === ExecutionKind.Entry ? "3" : "1",
				fees: kind === ExecutionKind.Entry ? fee : "0",
			});
			const replay = replayPosition(
				TradeSide.Long,
				[
					fill(ExecutionKind.Entry, "100", 9),
					...exits.map((price, at) => fill(ExecutionKind.Exit, price, 10 + at)),
				],
				{ symbol: "AAPL", accountCurrency: "USD" },
			);
			if (!replay.ok) throw new Error(replay.error);
			const totals = positionTotals(TradeSide.Long, replay.steps);
			expect(
				outcomeOf(
					{ ...totals, executionCount: replay.steps.length },
					within(range),
				),
			).toBe(Breakeven);
		},
	);

	it("takes only a close at the entry price with a range of zero", () => {
		expect(outcomeOf({ netPnl: "-7", fees: "7" }, within("0"))).toBe(Breakeven);
		expect(outcomeOf({ netPnl: "-6.99", fees: "7" }, within("0"))).toBe(Loss);
	});

	it("reads a range in R from the first risk of the trade", () => {
		const tenth = within("0.1", BreakevenUnit.R);
		const trade = { netPnl: "-27", fees: "7", riskCurrency: "USD" };
		expect(outcomeOf({ ...trade, initialRiskAmount: "200" }, tenth)).toBe(
			Breakeven,
		);
		expect(outcomeOf({ ...trade, initialRiskAmount: "199" }, tenth)).toBe(Loss);
		for (const risk of [
			{ initialRiskAmount: null },
			{ initialRiskAmount: "0" },
			{ initialRiskAmount: "200", riskCurrency: "EUR" },
		]) {
			expect(outcomeOf({ ...trade, ...risk }, tenth)).toBe(Loss);
			expect(outcomeOf({ ...trade, ...risk }, within("20"))).toBe(Breakeven);
		}
	});
});

describe("the setting", () => {
	it("accepts zero and refuses what is not an amount", () => {
		for (const value of ["", "0", "5", "0.1", ".5"])
			expect(breakevenWithinSchema.safeParse(value).success, value).toBe(true);
		for (const value of ["-1", "five", "1,000", "1e3", "Infinity"])
			expect(breakevenWithinSchema.safeParse(value).success, value).toBe(false);
	});

	it("says what it does only while it is on", () => {
		const fees =
			"Net P&L, the average trade and the profit factor still count its fees.";
		expect(breakevenNote([], formatMoney)).toBeNull();
		expect(breakevenNote([off, off], formatMoney)).toBeNull();
		expect(breakevenNote([within("5")], formatMoney)).toBe(
			`A result within $5.00 before fees counts as breakeven. ${fees}`,
		);
		expect(
			breakevenNote([within("0.1", BreakevenUnit.R)], formatMoney),
		).toContain("within 0.1R before fees");
		expect(breakevenNote([off, within("5")], formatMoney)).toBe(
			`Each account has its own range for a breakeven trade. ${fees}`,
		);
	});
});

describe("the win rate that the average win and loss need", () => {
	const needOf = (pnls: number[]) =>
		summarizeGroup(pnls.map(counted)).neededWinRate;

	it("is 25% for an average win of 300 and an average loss of 100", () => {
		expect(needOf([300, -100])).toBe(25);
		expect(needOf([200, 400, -50, -150, 0])).toBe(25);
	});

	it("is not known without a win or without a loss", () => {
		expect(needOf([300, 0])).toBeNull();
		expect(needOf([-100, 0])).toBeNull();
		expect(needOf([])).toBeNull();
		expect(neededWinRateText(null, 40)).toBeNull();
	});

	it("is one line that says when few trades are behind it", () => {
		expect(neededWinRateText(25, 20)).toBe(
			"You need 25% at your average win and loss.",
		);
		expect(neededWinRateText(38.2, 19)).toBe(
			"You need 38% at your average win and loss. Few trades.",
		);
	});

	it("leaves a breakeven trade out of the averages, and keeps its money", () => {
		const trades = [
			counted(300),
			counted(-100),
			{ netPnl: -7, outcome: Breakeven },
		];
		const group = summarizeGroup(trades);
		expect(group).toMatchObject({ wins: 1, losses: 1, breakeven: 1 });
		expect(group).toMatchObject({ totalPnl: 193, neededWinRate: 25 });
		expect(computePayoffRatio(trades).ratio).toBe(3);
	});
});
