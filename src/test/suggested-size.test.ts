import { describe, expect, it } from "vitest";
import { formatMoney } from "@/lib/currency";
import { type OpenRisk, togetherText, toOpenRisk } from "@/lib/open-risk";
import type { OverallFacts } from "@/lib/prop-limits";
import {
	evaluateEntry,
	type RuleContext,
	RuleOutcome,
} from "@/lib/risk-rule-evaluation";
import { DailyLossUnit, type RiskRules } from "@/lib/risk-rules";
import { ruleEntryOf } from "@/lib/rule-entry";
import { suggestSize } from "@/lib/suggested-size";
import { TradeSide } from "@/lib/trade";
import type { TradeCaptureValues } from "@/lib/trade-capture";

const values: TradeCaptureValues = {
	symbol: "XAUUSD",
	side: TradeSide.Long,
	entryDate: "2026-12-24T21:12:00Z",
	entryPrice: "4446.20",
	initialStopPrice: "4437.80",
	quantity: "",
	balanceAccount: "14034.92",
};
const contextOf = (
	rules: Omit<RiskRules, "v">,
	facts: Partial<RuleContext> = {},
): RuleContext => ({
	currency: "USD",
	version: {
		version: 1,
		timezone: "UTC",
		dayEndsAt: 0,
		rules: { v: 1, ...rules },
	},
	dayKey: "2026-12-24",
	realizedPnl: 0,
	missingPnlCount: 0,
	enteredCount: 0,
	dayStartBalance: 10000,
	recentClosed: [],
	...facts,
});
const openTrade = (patch: Partial<OpenRisk> = {}): OpenRisk => ({
	id: 1,
	symbol: "XAUUSDm",
	side: TradeSide.Long,
	entryDate: "2026-12-24T20:58:00Z",
	quantity: 0.14,
	risk: 116.2,
	unit: "lots",
	...patch,
});
const amount = (value: string) => ({
	dailyLoss: { unit: DailyLossUnit.Amount, value },
});

describe("suggested size", () => {
	it("rounds down to a lot step inside the smallest limit", () => {
		// 1.5% is $210.52, less $116.20 that is open. One lot risks $840.
		const context = contextOf({ maxTradeRiskPercent: "1.5", ...amount("300") });
		expect(suggestSize(values, context, [openTrade()])).toEqual({
			size: "0.11",
		});
		expect(suggestSize(values, context, [])).toEqual({ size: "0.25" });
	});

	it.each([
		["the amount limit", { maxTradeRiskAmount: "84" }, "0.10"],
		["the daily loss limit, which breaks at the limit", amount("84"), "0.09"],
		[
			"a daily loss limit in percent",
			{ dailyLoss: { unit: DailyLossUnit.BalancePercent, value: "1" } },
			"0.11",
		],
	])("respects %s", (_name, rules, size) => {
		expect(suggestSize(values, contextOf(rules), [])).toEqual({ size });
	});

	describe("with the overall loss limit of a prop account", () => {
		// One lot risks $840.
		const overall = (patch: Partial<OverallFacts> = {}): OverallFacts => ({
			startingBalance: 10_000,
			lossLimit: 1_000,
			profitTarget: null,
			result: -916,
			missingCount: 0,
			trail: null,
			...patch,
		});
		const none = contextOf({});

		it("stays below the overall room, also without rules", () => {
			expect(suggestSize(values, none, [], overall())).toEqual({
				size: "0.09",
			});
			const context = contextOf({ maxTradeRiskAmount: "42" });
			expect(suggestSize(values, context, [], overall())).toEqual({
				size: "0.05",
			});
		});

		it("takes the open trades off, and suggests nothing past the limit", () => {
			const small = openTrade({ risk: 42 });
			expect(suggestSize(values, none, [small], overall())).toEqual({
				size: "0.04",
			});
			for (const result of [-1_000, -999])
				expect(suggestSize(values, none, [], overall({ result }))).toEqual({
					reason: "No size fits your loss limits.",
				});
		});

		it("says why there is no size when the room or an open risk is unknown", () => {
			expect(
				suggestSize(values, none, [], overall({ missingCount: 1 })),
			).toEqual({
				reason:
					"No size to suggest. Your overall room is unknown. 1 closed trade has no result.",
			});
			expect(
				suggestSize(values, none, [openTrade({ risk: null })], overall()),
			).toMatchObject({ reason: expect.stringContaining("overall room") });
		});

		it("changes nothing without an overall limit", () => {
			const target = overall({ lossLimit: null, profitTarget: 500 });
			expect(suggestSize(values, none, [], target)).toBeNull();
		});
	});

	it("keeps the money rules after a stop-out, and one more step does not", () => {
		const rules = { maxTradeRiskAmount: "210", ...amount("400") };
		for (const realizedPnl of [-250, -100, 0, 80]) {
			const context = contextOf(rules, { realizedPnl });
			const result = suggestSize(values, context, []);
			if (!result || !("size" in result)) throw new Error("Expected a size");
			const isKept = (quantity: number) => {
				const entry = ruleEntryOf(
					{ ...values, quantity: String(quantity), exitPrice: "4437.80" },
					"USD",
				);
				return evaluateEntry(context, entry).outcomes.every(
					({ outcome }) => outcome !== RuleOutcome.Violated,
				);
			};
			expect(isKept(Number(result.size))).toBe(true);
			expect(isKept(Number(result.size) + 0.01)).toBe(false);
		}
	});

	it("counts every open trade against the daily loss, and only the symbol against one trade", () => {
		const other = openTrade({ symbol: "US500", risk: 216 });
		expect(
			suggestSize(values, contextOf({ maxTradeRiskAmount: "84" }), [other]),
		).toEqual({ size: "0.10" });
		expect(suggestSize(values, contextOf(amount("300")), [other])).toEqual({
			size: "0.09",
		});
	});

	it("uses a finer step for coins that Binance quotes in USDT", () => {
		const coin = {
			...values,
			symbol: "BTCUSDT",
			entryPrice: "95000",
			initialStopPrice: "94000",
		};
		const context = contextOf({ maxTradeRiskAmount: "12.5" });
		expect(suggestSize(coin, context, [])).toEqual({ size: "0.012" });
	});

	it.each([
		["stop", { initialStopPrice: "" }, "Add a stop"],
		["balance", { balanceAccount: "" }, "Add your balance"],
		["rate", { symbol: "EURJPY" }, "Add the FX rate"],
		["quote currency", { symbol: "SYNTH" }, "Add the quote currency"],
		["valid stop", { initialStopPrice: "5000" }, "Add a valid stop"],
	])("says that the %s is missing", (_name, patch, text) => {
		const result = suggestSize(
			{ ...values, ...patch },
			contextOf({ maxTradeRiskPercent: "1.5" }),
			[],
		);
		expect(result).toEqual({ reason: expect.stringContaining(text) });
	});

	it("gives no size when a fact is unknown or no room is left", () => {
		const reason = { reason: expect.any(String) };
		const daily = amount("300");
		const unknown = openTrade({ risk: null });
		expect(suggestSize(values, contextOf(daily), [unknown])).toEqual(reason);
		expect(
			suggestSize(values, contextOf({ maxTradeRiskAmount: "84" }), [unknown]),
		).toEqual(reason);
		expect(
			suggestSize(values, contextOf(daily, { missingPnlCount: 1 }), []),
		).toEqual(reason);
		expect(
			suggestSize(values, contextOf(daily, { realizedPnl: -300 }), []),
		).toEqual({ reason: "No size fits your loss limits." });
	});

	it("gives nothing without a loss limit", () => {
		expect(
			suggestSize(values, contextOf({ maxTradesPerDay: 3 }), []),
		).toBeNull();
	});
});

describe("open risk", () => {
	const stored = {
		id: 1,
		symbol: "XAUUSD",
		side: TradeSide.Long,
		entryDate: new Date("2026-12-24T20:58:00Z"),
		entryPrice: "4437.20",
		quantity: "0.14",
		closedQuantity: null,
		initialStopPrice: "4428.90",
		managementStopPrice: null,
		initialRiskSnapshot: null,
	};

	it.each([
		["the initial stop", {}, 116.2],
		["what is left after a partial exit", { closedQuantity: "0.07" }, 58.1],
		["the moved stop", { managementStopPrice: "4432.20" }, 70],
		["a stop past the entry", { managementStopPrice: "4440" }, 0],
	])("uses %s", (_name, patch, risk) => {
		expect(toOpenRisk({ ...stored, ...patch }, "USD").risk).toBeCloseTo(
			risk,
			6,
		);
	});

	it.each([
		["no stop", { initialStopPrice: null }],
		["an unknown contract", { symbol: "SYNTH" }],
		["a missing rate", { symbol: "EURJPY" }],
	])("is unknown, not zero, with %s", (_name, patch) => {
		expect(toOpenRisk({ ...stored, ...patch }, "USD").risk).toBeNull();
	});

	const text = (open: OpenRisk[], risk: number | null = 117.6) =>
		togetherText(
			open,
			{ side: TradeSide.Long, quantity: "0.14", risk, unit: "lots" },
			"USD",
			() => "20:58",
			formatMoney,
		);

	it("adds the two together in one sentence", () => {
		expect(text([])).toBeNull();
		expect(text([openTrade()])).toBe(
			"Adds to your open long from 20:58. Together 0.28 lots, $233.80 at risk.",
		);
		expect(text([openTrade(), openTrade({ id: 2 })])).toBe(
			"Adds to your 2 open longs. Together 0.42 lots, $350.00 at risk.",
		);
		expect(text([openTrade({ side: TradeSide.Short })])).toBe(
			"You already have an open short from 20:58. If both stop out, $233.80 at risk.",
		);
		expect(text([openTrade({ risk: null })])).toContain("unknown");
	});
});
