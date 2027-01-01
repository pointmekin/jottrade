import type { z } from "zod";
import { roundCents } from "./currency";
import type { Realization } from "./position";
import { positiveDecimal } from "./trade-risk-schema";
import { type DayClock, tradingDay } from "./trading-day";

/** Does the lowest balance allowed stay, or does it follow the best day end? */
export const OverallLimitKind = {
	Fixed: "FIXED",
	Trailing: "TRAILING",
} as const;
export type OverallLimitKind =
	(typeof OverallLimitKind)[keyof typeof OverallLimitKind];

/** Where a limit that moves up stops. Prop firms differ, so the trader chooses. */
export const OverallLimitStop = {
	Start: "START",
	Balance: "BALANCE",
	Never: "NEVER",
} as const;
export type OverallLimitStop =
	(typeof OverallLimitStop)[keyof typeof OverallLimitStop];

export type OverallLimitRule = {
	overallLimitKind: OverallLimitKind;
	/** Null for a fixed limit. */
	overallLimitStop: OverallLimitStop | null;
	/** Only for a limit that stops at another balance. */
	overallLimitStopBalance: string | null;
};

export const FIXED_LIMIT: OverallLimitRule = {
	overallLimitKind: OverallLimitKind.Fixed,
	overallLimitStop: null,
	overallLimitStopBalance: null,
};

const isEmpty = (value: string | null | undefined) =>
	value === "" || value === null;

type SentLimits = {
	startingBalance?: string | null;
	overallLossLimit?: string | null;
	overallLimitKind?: OverallLimitKind;
	overallLimitStop?: OverallLimitStop | "" | null;
	overallLimitStopBalance?: string | null;
};

/** The questions about a limit that moves are open only for a limit that moves. */
export function checkOverallLimit(
	limits: SentLimits,
	context: Pick<z.core.$RefinementCtx, "addIssue">,
) {
	const { startingBalance, overallLossLimit, overallLimitStop } = limits;
	if (
		limits.overallLimitKind !== OverallLimitKind.Trailing ||
		isEmpty(overallLossLimit)
	)
		return;
	const refuse = (path: keyof OverallLimitRule, message: string) =>
		context.addIssue({ code: "custom", path: [path], message });
	if (!overallLimitStop)
		refuse("overallLimitStop", "Choose where the limit stops.");
	if (overallLimitStop !== OverallLimitStop.Balance) return;
	const stop = positiveDecimal.safeParse(limits.overallLimitStopBalance);
	if (!stop.success)
		refuse(
			"overallLimitStopBalance",
			"Enter the balance where the limit stops.",
		);
	else if (
		startingBalance &&
		overallLossLimit &&
		Number(stop.data) <= Number(startingBalance) - Number(overallLossLimit)
	)
		refuse(
			"overallLimitStopBalance",
			"Enter a balance above the starting balance minus the limit.",
		);
}

/** The same questions for a change that names only some fields, with the saved values for the others. */
export function overallLimitProblem(
	saved: SentLimits,
	sent: SentLimits,
): string | null {
	const problems: string[] = [];
	const named = Object.fromEntries(
		Object.entries(sent).filter(([, value]) => value !== undefined),
	);
	checkOverallLimit(
		{ ...saved, ...named },
		{
			addIssue: (issue) => {
				if (typeof issue !== "string" && issue.message)
					problems.push(issue.message);
			},
		},
	);
	return problems[0] ?? null;
}

/** What to store. Without a limit there is nothing to move. Null when the client sent neither. */
export function overallLimitPatch({
	overallLossLimit,
	overallLimitKind,
	overallLimitStop,
	overallLimitStopBalance,
}: SentLimits): OverallLimitRule | null {
	if (isEmpty(overallLossLimit)) return FIXED_LIMIT;
	if (overallLimitKind === undefined) return null;
	if (overallLimitKind === OverallLimitKind.Fixed) return FIXED_LIMIT;
	return {
		overallLimitKind,
		overallLimitStop: overallLimitStop || null,
		overallLimitStopBalance:
			overallLimitStop === OverallLimitStop.Balance
				? overallLimitStopBalance || null
				: null,
	};
}

/** The results of one trading day, added up. */
export type DayResult = { day: string; amount: number };

/** One item for each day, in the order of the days. */
export function addByDay(items: DayResult[]): DayResult[] {
	const amounts = new Map<string, number>();
	for (const { day, amount } of items)
		amounts.set(day, (amounts.get(day) ?? 0) + amount);
	return [...amounts]
		.map(([day, amount]) => ({ day, amount }))
		.sort((a, b) => a.day.localeCompare(b.day));
}

export const dayResults = (realized: Realization[], clock: DayClock) =>
	addByDay(
		realized.map(({ at, amount }) => ({ day: tradingDay(at, clock), amount })),
	);

// A crypto result has up to 8 decimals. Without this, the rest of a float can make a day end look higher.
export const exact = (value: number) => Math.round(value * 1e8) / 1e8;

export const totalOf = (days: DayResult[]) =>
	exact(days.reduce((total, { amount }) => total + amount, 0));

/** What is left before the limit. Zero or less is a limit that is reached. It rounds once, because two rounded parts can add a cent that is not there. */
export const roomLeft = (lossLimit: number, result: number, rise = 0) =>
	roundCents(lossLimit + result - rise);

/** How far the lowest balance allowed is above its start, and the day end that moved it there. */
export type LimitRise = { amount: number; day: string | null };

/**
 * How far a limit that moves is up after these days, which are over and in order.
 * `cap` is the most that it can move. Null is a limit that never stops.
 */
export function limitRise(days: DayResult[], cap: number | null): LimitRise {
	let result = 0;
	let rise: LimitRise = { amount: 0, day: null };
	for (const { day, amount } of days) {
		result += amount;
		const next = Math.min(exact(result), cap ?? Number.POSITIVE_INFINITY);
		if (next > rise.amount) rise = { amount: next, day };
	}
	return rise;
}

/** The most that the lowest balance can move up. */
export function riseCap(
	startingBalance: number,
	lossLimit: number,
	{ overallLimitStop, overallLimitStopBalance }: OverallLimitRule,
): number | null {
	if (overallLimitStop === OverallLimitStop.Start) return lossLimit;
	if (
		overallLimitStop === OverallLimitStop.Balance &&
		overallLimitStopBalance !== null
	)
		return exact(
			Number(overallLimitStopBalance) - (startingBalance - lossLimit),
		);
	return null;
}
