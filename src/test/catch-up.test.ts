import { describe, expect, it } from "vitest";
import {
	answerIn,
	barHeights,
	brokenRuleSentence,
	CatchUpAnswer,
	mistakesByUse,
	mistakesOnCard,
	newRound,
	saidSomething,
	swipeCounts,
	withAnswer,
	withFailure,
	withLater,
	withMistakes,
	withoutLastAnswer,
} from "@/lib/catch-up";
import { formatMoney } from "@/lib/currency";
import {
	RiskRuleKind,
	RuleOutcome,
	type RuleResult,
} from "@/lib/risk-rule-evaluation";

const NOTHING = { note: null, mistake: "" };

describe("a round", () => {
	const two = withAnswer(
		withAnswer(newRound(1), 7, CatchUpAnswer.Reviewed, NOTHING),
		8,
		CatchUpAnswer.Later,
		{ note: "Waited", mistake: "" },
	);

	it("takes back the last answer and keeps the words", () => {
		const one = withoutLastAnswer(two);
		expect(answerIn(one, 8)).toBeUndefined();
		expect(answerIn(one, 7)).toBe(CatchUpAnswer.Reviewed);
		expect(one.said[8].note).toBe("Waited");
	});

	it("brings a card back with the reason, until it gets an answer", () => {
		const failed = withFailure(two, 7, "Not saved.");
		expect(answerIn(failed, 7)).toBeUndefined();
		expect(failed.failures[7]).toBe("Not saved.");
		const again = withAnswer(failed, 7, CatchUpAnswer.Reviewed, NOTHING);
		expect(again.failures[7]).toBeUndefined();
		// Undo takes the last answer, which is now this one.
		expect(answerIn(withoutLastAnswer(again), 7)).toBeUndefined();
	});

	it("puts a trade that is kept again at the end", () => {
		expect(withLater([1, 2, 3], 1)).toEqual([2, 3, 1]);
	});

	it("knows a card with words", () => {
		expect(saidSomething(undefined)).toBe(false);
		expect(saidSomething(NOTHING)).toBe(false);
		expect(saidSomething({ note: null, mistake: "FOMO" })).toBe(true);
	});
});

describe("the mistakes on a card", () => {
	const order = mistakesByUse([
		{ mistake: "FOMO", count: 4 },
		{ mistake: null, count: 9 },
	]);

	it("starts with the ones that the trader chooses most", () => {
		expect(order[0]).toBe("FOMO");
		const { words, moreCount } = mistakesOnCard(order, [], false);
		expect(words).toHaveLength(5);
		expect(moreCount).toBe(order.length - 5);
	});

	it("shows a chosen one from the longer list in the place of one that is not", () => {
		const hidden = order[7];
		const { words, moreCount } = mistakesOnCard(
			order,
			[order[4], hidden],
			false,
		);
		expect(words).toHaveLength(5);
		expect(words).toContain(order[4]);
		expect(words).toContain(hidden);
		expect(moreCount).toBe(order.length - 5);
	});

	it("shows a word that is only in an import", () => {
		expect(mistakesOnCard(order, ["Bored"], true).words).toContain("Bored");
	});

	it("says the mistake with the answer, and keeps the capitals of FOMO", () => {
		expect(withMistakes("Reviewed", [])).toBe("Reviewed");
		expect(withMistakes("Reviewed", ["Moved stop", "FOMO"])).toBe(
			"Reviewed, moved stop, FOMO",
		);
	});
});

describe("a broken rule", () => {
	const entry = "2026-12-22T14:10:00.000Z";
	const result = (patch: Partial<RuleResult>): RuleResult => ({
		kind: RiskRuleKind.Cooldown,
		outcome: RuleOutcome.Violated,
		limit: 30,
		actual: 1,
		reason: null,
		until: "2026-12-22T14:34:00.000Z",
		...patch,
	});

	it.each([
		[{}, "You entered 6 min after a loss. Your rule is 30 min."],
		[
			{ actual: 3, until: "2026-12-22T14:39:30.000Z" },
			"You entered under 1 min after 3 losses in a row. Your rule is 30 min.",
		],
		[
			{ kind: RiskRuleKind.DailyTradeCount, limit: 3, actual: 4 },
			"This was trade 4 of the day. Your rule is 3.",
		],
		[
			{ kind: RiskRuleKind.TradeRiskPercent, limit: 1, actual: 1.456 },
			"You risked 1.46%. Your rule is 1%.",
		],
		[
			{ kind: RiskRuleKind.RequiredStop, limit: null, actual: null },
			"You logged this trade with no stop. Your rule needs one.",
		],
		[
			{ kind: RiskRuleKind.LosingAdd, limit: 97.5, actual: 95 },
			"You added to a losing trade: entry 95, average 97.5. Your rule is not to add.",
		],
		[
			{ kind: RiskRuleKind.OpenPositions, limit: 2, actual: 3 },
			"This was open position 3 for the symbol and side. Your rule is 2.",
		],
	])("is a fact with the value and the limit: %o", (patch, sentence) => {
		expect(brokenRuleSentence(result(patch), entry, "USD", formatMoney)).toBe(
			sentence,
		);
	});
});

describe("a swipe", () => {
	it.each([
		["a third of the width", 130, 0, true],
		["a short drag", 100, 0.1, false],
		["a flick", 60, 0.8, true],
		["a flick that is too short", 40, 0.8, false],
		["a drag that goes back at the end", 60, -0.8, false],
		["a flick to the left", -60, -0.8, true],
	])("%s", (_, dx, speed, counts) => {
		expect(swipeCounts(dx, 390, speed)).toBe(counts);
	});
});

it("keeps a small result in view next to a large one", () => {
	expect(barHeights([100, -1, 0])).toEqual([1, 0.3, 0.3]);
	expect(barHeights([0, 0])).toEqual([0.3, 0.3]);
	expect(barHeights([])).toEqual([]);
});
