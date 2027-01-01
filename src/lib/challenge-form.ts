import { z } from "zod";
import type { ChallengeRules } from "./challenge-test";
import {
	checkOverallLimit,
	OverallLimitKind,
	OverallLimitStop,
	overallLimitPatch,
} from "./overall-limit";
import { isLimitInsideBalance, LIMIT_ABOVE_BALANCE } from "./prop-limits";
import { DailyLossUnit, type RiskRules } from "./risk-rules";
import { positiveDecimal } from "./trade-risk-schema";

const empty = z.literal("");
const MAX_MIN_DAYS = 100;

const isPositive = (value: string) => positiveDecimal.safeParse(value).success;
const required = (message: string) =>
	z.string().trim().refine(isPositive, message);

/** What the trader fills in, and what the address of the page keeps. Nothing of it is saved. */
export const challengeFormSchema = z
	.object({
		/** The first and the last day to use. Empty is no bound. */
		from: z.union([empty, z.iso.date()]),
		to: z.union([empty, z.iso.date()]),
		startingBalance: required("Enter the starting balance."),
		dailyLoss: z.union([empty, positiveDecimal]),
		dailyLossUnit: z.enum(DailyLossUnit),
		overallLossLimit: required("Enter the overall loss limit."),
		overallLimitKind: z.enum(OverallLimitKind),
		overallLimitStop: z.union([empty, z.enum(OverallLimitStop)]),
		overallLimitStopBalance: z.string().trim(),
		profitTarget: required("Enter the profit target."),
		minDays: z
			.string()
			.trim()
			.refine(
				(value) =>
					value === "" ||
					(/^\d{1,3}$/.test(value) &&
						Number(value) >= 1 &&
						Number(value) <= MAX_MIN_DAYS),
				`Enter a whole number from 1 to ${MAX_MIN_DAYS}, or leave it empty.`,
			),
	})
	.refine(isLimitInsideBalance, LIMIT_ABOVE_BALANCE)
	.refine(({ from, to }) => !from || !to || from <= to, {
		path: ["to"],
		message: "Choose a last day that is not before the first day.",
	})
	.refine(
		({ dailyLoss, dailyLossUnit }) =>
			dailyLossUnit === DailyLossUnit.Amount || Number(dailyLoss) <= 100,
		{ path: ["dailyLoss"], message: "Enter 100 or less." },
	)
	.superRefine(checkOverallLimit);

export type ChallengeForm = z.infer<typeof challengeFormSchema>;

export const EMPTY_CHALLENGE: ChallengeForm = {
	from: "",
	to: "",
	startingBalance: "",
	dailyLoss: "",
	dailyLossUnit: DailyLossUnit.Amount,
	overallLossLimit: "",
	overallLimitKind: OverallLimitKind.Fixed,
	overallLimitStop: "",
	overallLimitStopBalance: "",
	profitTarget: "",
	minDays: "",
};

type SavedLimits = {
	startingBalance: string | null;
	overallLossLimit: string | null;
	profitTarget: string | null;
	overallLimitKind: OverallLimitKind;
	overallLimitStop: OverallLimitStop | null;
	overallLimitStopBalance: string | null;
};

/** The limits of a prop account and its daily rule, as a first value of each field. */
export const challengeFormOf = (
	limits: SavedLimits,
	rules: Pick<RiskRules, "dailyLoss"> | undefined,
): ChallengeForm => ({
	...EMPTY_CHALLENGE,
	startingBalance: limits.startingBalance ?? "",
	overallLossLimit: limits.overallLossLimit ?? "",
	profitTarget: limits.profitTarget ?? "",
	overallLimitKind: limits.overallLimitKind,
	overallLimitStop: limits.overallLimitStop ?? "",
	overallLimitStopBalance: limits.overallLimitStopBalance ?? "",
	dailyLoss: rules?.dailyLoss?.value ?? "",
	dailyLossUnit: rules?.dailyLoss?.unit ?? DailyLossUnit.Amount,
});

/** A field that is hidden can hold an old value, so `overallLimitPatch` leaves it out. */
export function toChallengeRules(form: ChallengeForm): ChallengeRules {
	const overall = overallLimitPatch(form);
	if (!overall) throw new Error("The overall limit has no kind.");
	return {
		startingBalance: Number(form.startingBalance),
		lossLimit: Number(form.overallLossLimit),
		target: Number(form.profitTarget),
		minDays: Number(form.minDays || 1),
		dailyLoss: form.dailyLoss
			? { unit: form.dailyLossUnit, value: form.dailyLoss }
			: undefined,
		overall,
	};
}
