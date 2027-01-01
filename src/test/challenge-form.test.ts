import { describe, expect, it } from "vitest";
import {
	type ChallengeForm,
	challengeFormOf,
	challengeFormSchema,
	EMPTY_CHALLENGE,
	toChallengeRules,
} from "@/lib/challenge-form";
import { ChallengeOutcome, type ChallengeStart } from "@/lib/challenge-test";
import {
	countText,
	endText,
	fewDaysText,
	rulesText,
} from "@/lib/challenge-text";
import { formatMoney } from "@/lib/currency";
import {
	FIXED_LIMIT,
	OverallLimitKind,
	OverallLimitStop,
} from "@/lib/overall-limit";
import { DailyLossUnit } from "@/lib/risk-rules";

const FORM: ChallengeForm = {
	...EMPTY_CHALLENGE,
	startingBalance: "10000",
	overallLossLimit: "1000",
	profitTarget: "800",
};
const problemsOf = (changes: Partial<ChallengeForm>) =>
	challengeFormSchema
		.safeParse({ ...FORM, ...changes })
		.error?.issues.map(({ path }) => path.join(".")) ?? [];

describe("the form", () => {
	it("needs the balance, the overall limit and the target", () => {
		expect(problemsOf({})).toEqual([]);
		expect(problemsOf(EMPTY_CHALLENGE)).toEqual([
			"startingBalance",
			"overallLossLimit",
			"profitTarget",
		]);
	});

	it("refuses values that cannot be a challenge", () => {
		expect(problemsOf({ overallLossLimit: "10001" })).toEqual([
			"overallLossLimit",
		]);
		expect(problemsOf({ from: "2026-02-01", to: "2026-01-01" })).toEqual([
			"to",
		]);
		expect(problemsOf({ minDays: "0" })).toEqual(["minDays"]);
		expect(problemsOf({ minDays: "2.5" })).toEqual(["minDays"]);
		expect(problemsOf({ dailyLoss: "-1" })).toEqual(["dailyLoss"]);
		expect(
			problemsOf({
				dailyLoss: "101",
				dailyLossUnit: DailyLossUnit.BalancePercent,
			}),
		).toEqual(["dailyLoss"]);
		expect(problemsOf({ overallLimitKind: OverallLimitKind.Trailing })).toEqual(
			["overallLimitStop"],
		);
	});

	it("starts with the limits of a prop account, and its daily rule", () => {
		const saved = {
			startingBalance: "50000.00",
			overallLossLimit: "2000.00",
			profitTarget: null,
			overallLimitKind: OverallLimitKind.Trailing,
			overallLimitStop: OverallLimitStop.Start,
			overallLimitStopBalance: null,
		};
		const dailyLoss = { unit: DailyLossUnit.BalancePercent, value: "5" };
		expect(challengeFormOf(saved, { dailyLoss })).toEqual({
			...EMPTY_CHALLENGE,
			startingBalance: "50000.00",
			overallLossLimit: "2000.00",
			overallLimitKind: OverallLimitKind.Trailing,
			overallLimitStop: OverallLimitStop.Start,
			dailyLoss: "5",
			dailyLossUnit: DailyLossUnit.BalancePercent,
		});
	});

	it("leaves out a stop that the trader filled in before the choice of a fixed limit", () => {
		expect(
			toChallengeRules({
				...FORM,
				overallLimitStop: OverallLimitStop.Balance,
				overallLimitStopBalance: "10100",
			}),
		).toMatchObject({ overall: FIXED_LIMIT, minDays: 1, dailyLoss: undefined });
	});
});

describe("the words", () => {
	const startOf = (outcome: ChallengeOutcome): ChallengeStart => ({
		day: "2026-11-03",
		outcome,
		endDay: "2026-11-09",
		tradingDays: 5,
	});

	it("counts the target and each other end, and not as a percent", () => {
		const { Target, DailyLimit, Unfinished, Unknown } = ChallengeOutcome;
		expect(
			countText([Target, DailyLimit, DailyLimit, Unfinished].map(startOf)),
		).toEqual({
			reached: "1 of 4 starts reached the target.",
			others: "2 hit the daily limit. 1 was not finished.",
		});
		expect(countText([startOf(Unknown)])).toEqual({
			reached: "0 of 1 start reached the target.",
			others: "1 cannot be known, because a closed trade has no result.",
		});
		expect(fewDaysText(0)).toMatch(/^No trading days to use\./);
	});

	it("names the kind of the overall limit", () => {
		const text = (form: ChallengeForm) =>
			rulesText(toChallengeRules(form), formatMoney).join(" ");
		expect(text(FORM)).toContain(
			"Overall loss limit $1,000.00: a balance of $9,000.00. It does not move up with your balance.",
		);
		expect(
			text({
				...FORM,
				minDays: "4",
				overallLimitKind: OverallLimitKind.Trailing,
				overallLimitStop: OverallLimitStop.Start,
			}),
		).toMatch(
			/It moves up at the end of each day\. It stops at \$10,000\.00\..*after 4 or more trading days\./,
		);
	});

	it("says why a start ended", () => {
		const last = {
			dayResult: -520,
			dailyLimit: 500,
			balance: 8_980,
			lowest: 9_000,
		};
		const text = (outcome: ChallengeOutcome) =>
			endText(startOf(outcome), last, toChallengeRules(FORM), formatMoney);
		expect(text(ChallengeOutcome.DailyLimit)).toContain(
			"the loss of the day was $520.00. The daily limit was $500.00.",
		);
		expect(text(ChallengeOutcome.OverallLimit)).toContain(
			"the balance was $8,980.00. The lowest balance allowed was $9,000.00.",
		);
		expect(text(ChallengeOutcome.Unfinished)).toMatch(
			/at a balance of \$8,980\.00\. The target was \$10,800\.00\.$/,
		);
		expect(
			endText(
				startOf(ChallengeOutcome.Unfinished),
				{ ...last, balance: 10_900 },
				toChallengeRules({ ...FORM, minDays: "9" }),
				formatMoney,
			),
		).toMatch(/but this start has 5 of the 9 trading days that it needs\.$/);
	});
});
