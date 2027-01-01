import { describe, expect, it } from "vitest";
import { formatMoney } from "@/lib/currency";
import { habitGroupSearch } from "@/lib/journal-search";
import { PlaybookCriterionKind } from "@/lib/playbook";
import { CriterionResult } from "@/lib/playbook-check";
import { RiskRuleKind } from "@/lib/risk-rule-evaluation";
import { DailyLossUnit } from "@/lib/risk-rules";
import { ruleLimitText } from "@/lib/rule-limit";
import {
	hasSuggestion,
	ruleSuggestionSchema,
	stricterThanSaved,
} from "@/lib/rule-suggestion";
import { conditionResults } from "@/lib/strategy-conditions";
import { counted } from "./trade-fixtures";

describe("ruleSuggestionSchema", () => {
	it("keeps good values and drops bad ones", () => {
		const suggestion = ruleSuggestionSchema.parse({
			tradesPerDay: 3,
			minutes: -5,
			riskAmount: "x",
		});
		expect(suggestion).toEqual({ tradesPerDay: 3 });
		expect(hasSuggestion(suggestion)).toBe(true);
		expect(hasSuggestion(ruleSuggestionSchema.parse({}))).toBe(false);
	});
});

describe("stricterThanSaved", () => {
	const saved = {
		v: 1,
		maxTradeRiskAmount: "100.00",
		maxTradesPerDay: 3,
		cooldown: { afterLosses: 2, minutes: 60 },
	} as const;

	it.each([
		["a looser limit", { tradesPerDay: 5, riskAmount: 250 }, {}],
		["an equal limit", { tradesPerDay: 3, riskAmount: 100 }, {}],
		["a shorter wait after more losses", { afterLosses: 3, minutes: 15 }, {}],
		["a stricter limit", { tradesPerDay: 2, riskAmount: 80 }, null],
		["a longer wait after fewer losses", { afterLosses: 1, minutes: 90 }, null],
		[
			"only the stricter half of a cooldown",
			{ afterLosses: 1, minutes: 15 },
			{ afterLosses: 1 },
		],
	])("handles %s", (_name, suggestion, kept) => {
		expect(stricterThanSaved(suggestion, saved)).toEqual(kept ?? suggestion);
	});

	it("keeps every value when no rule is saved", () => {
		const suggestion = {
			tradesPerDay: 5,
			riskAmount: 250,
			afterLosses: 1,
			minutes: 15,
		};
		expect(stricterThanSaved(suggestion, undefined)).toEqual(suggestion);
	});
});

describe("ruleLimitText", () => {
	const rules = {
		v: 1,
		requireStop: true,
		maxTradeRiskPercent: "1.5",
		dailyLoss: { unit: DailyLossUnit.Amount, value: "300" },
		maxTradesPerDay: 4,
		cooldown: { afterLosses: 1, minutes: 30 },
		noLosingAdds: true,
		maxOpenPositions: 2,
	} as const;

	it.each([
		[RiskRuleKind.RequiredStop, "On every trade"],
		[RiskRuleKind.TradeRiskPercent, "1.5% of balance"],
		[RiskRuleKind.TradeRiskAmount, null],
		[RiskRuleKind.DailyLoss, "$300.00"],
		[RiskRuleKind.DailyTradeCount, "4"],
		[RiskRuleKind.Cooldown, "30 min after 1 loss"],
		[RiskRuleKind.LosingAdd, "On every entry"],
		[RiskRuleKind.OpenPositions, "2 on each side"],
	])("says the limit of %s", (kind, text) => {
		expect(ruleLimitText(kind, rules, "USD", formatMoney)).toBe(text);
		expect(ruleLimitText(kind, null, "USD", formatMoney)).toBeNull();
	});
});

describe("conditionResults", () => {
	const criterion = {
		id: "a",
		kind: PlaybookCriterionKind.Entry,
		text: "Trend is up",
		required: true,
	};
	const check = (strategyId: number, result: CriterionResult) =>
		({ strategyId, items: [{ ...criterion, result }] }) as never;

	it("splits the checked trades, and ignores stale and missing answers", () => {
		const [result] = conditionResults([criterion], 3, [
			{ ...counted(40), playbookCheck: check(3, CriterionResult.Followed) },
			{ ...counted(-10), playbookCheck: check(3, CriterionResult.Broke) },
			{ ...counted(500), playbookCheck: check(9, CriterionResult.Followed) },
			{ ...counted(500), playbookCheck: null },
		]);
		expect(result.met).toMatchObject({ count: 1, totalPnl: 40 });
		expect(result.missed).toMatchObject({ count: 1, totalPnl: -10 });
	});

	it("ignores an answer from before the text of the condition changed", () => {
		const edited = { ...criterion, text: "Trend is down" };
		const [changed] = conditionResults([edited], 3, [
			{ ...counted(40), playbookCheck: check(3, CriterionResult.Followed) },
		]);
		expect(changed.met.count + changed.missed.count).toBe(0);
	});
});

describe("links of a row inside a filtered page", () => {
	it("adds a habit group to the ones in the scope", () => {
		expect(habitGroupSearch({}, "day-1").habit).toBe("day-1");
		expect(habitGroupSearch({ habit: "after-loss" }, "day-1").habit).toBe(
			"after-loss,day-1",
		);
		expect(habitGroupSearch({ habit: "day-1" }, "day-1").habit).toBe("day-1");
	});
});
