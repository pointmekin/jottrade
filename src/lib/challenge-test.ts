import { roundCents } from "./currency";
import { median } from "./insights";
import {
	exact,
	limitRise,
	OverallLimitKind,
	type OverallLimitRule,
	riseCap,
	roomLeft,
} from "./overall-limit";
import { dailyLossLimit, lossOfDay } from "./risk-rule-evaluation";
import type { RiskRules } from "./risk-rules";
import { type DayClock, tradingDay } from "./trading-day";

/** With fewer trading days, the page gives no count. 20 is a convention, not a statistical test. */
export const MIN_CHALLENGE_DAYS = 20;

export const isFewDays = (days: number) => days < MIN_CHALLENGE_DAYS;

export const ChallengeOutcome = {
	Target: "TARGET",
	DailyLimit: "DAILY_LIMIT",
	OverallLimit: "OVERALL_LIMIT",
	/** The days ran out. Not a target, and not a limit. */
	Unfinished: "UNFINISHED",
	/** A closed trade without a result came before the end. */
	Unknown: "UNKNOWN",
} as const;
export type ChallengeOutcome =
	(typeof ChallengeOutcome)[keyof typeof ChallengeOutcome];

export type ChallengeRules = {
	startingBalance: number;
	lossLimit: number;
	target: number;
	/** The fewest trading days before the target counts. */
	minDays: number;
	dailyLoss: RiskRules["dailyLoss"];
	overall: OverallLimitRule;
};

/** The result of one exit. Null when the closed trade has no result. */
export type ChallengeExit = { at: Date; amount: number | null };

/** A trading day: a day on which a trade or a part of one closed. */
export type ChallengeDay<Exit extends ChallengeExit = ChallengeExit> = {
	day: string;
	exits: Exit[];
};

/** The days that are over, in order, each with its exits in order. A day without an exit is not in it. */
export function challengeDays<Exit extends ChallengeExit>(
	exits: Exit[],
	{ clock, now }: { clock: DayClock; now: Date },
	range: { from?: string; to?: string } = {},
): ChallengeDay<Exit>[] {
	const today = tradingDay(now, clock);
	const days = new Map<string, Exit[]>();
	const ordered = [...exits].sort((a, b) => a.at.getTime() - b.at.getTime());
	for (const exit of ordered) {
		const day = tradingDay(exit.at, clock);
		if (day >= today) continue;
		if ((range.from && day < range.from) || (range.to && day > range.to))
			continue;
		const found = days.get(day);
		if (found) found.push(exit);
		else days.set(day, [exit]);
	}
	return [...days]
		.map(([day, items]) => ({ day, exits: items }))
		.sort((a, b) => a.day.localeCompare(b.day));
}

/** Where a start stands after some days. Each amount counts from the starting balance. */
type Standing = { total: number; rise: number };

export type DayWalk = {
	outcome: ChallengeOutcome | null;
	/** The time of the exit that ended the start. */
	endedAt: Date | null;
	/** The result of the day and of the start, up to the end. */
	dayResult: number;
	total: number;
	dailyLimit: number | null;
};

/** A limit comes first: an exit that reaches a limit ends the challenge, also when the balance is still at the target. */
function outcomeNow(
	rules: ChallengeRules,
	rise: number,
	{ total, dayResult, dailyLimit }: DayWalk,
	tradingDays: number,
): ChallengeOutcome | null {
	if (roomLeft(rules.lossLimit, total, rise) <= 0)
		return ChallengeOutcome.OverallLimit;
	if (dailyLimit !== null && lossOfDay(dayResult) >= dailyLimit)
		return ChallengeOutcome.DailyLimit;
	if (tradingDays >= rules.minDays && roundCents(total) >= rules.target)
		return ChallengeOutcome.Target;
	return null;
}

/** Goes through one day, exit by exit, and stops at the first limit or at the target. */
function walkDay(
	rules: ChallengeRules,
	before: Standing,
	exits: ChallengeExit[],
	tradingDays: number,
): DayWalk {
	const walk: DayWalk = {
		outcome: null,
		endedAt: null,
		dayResult: 0,
		total: before.total,
		dailyLimit: dailyLossLimit(rules, rules.startingBalance + before.total),
	};
	for (let index = 0; index < exits.length; index += 1) {
		const { at, amount } = exits[index];
		if (amount === null)
			return { ...walk, outcome: ChallengeOutcome.Unknown, endedAt: at };
		walk.dayResult = exact(walk.dayResult + amount);
		walk.total = exact(walk.total + amount);
		// Nobody knows the order of exits at the same time, so they count together.
		if (exits[index + 1]?.at.getTime() === at.getTime()) continue;
		const outcome = outcomeNow(rules, before.rise, walk, tradingDays);
		if (outcome) return { ...walk, outcome, endedAt: at };
	}
	return walk;
}

export type ChallengeStart = {
	/** The first day. */
	day: string;
	outcome: ChallengeOutcome;
	endDay: string;
	/** From the first day to the end, both counted. */
	tradingDays: number;
};

/** One start: from `days[from]` forward. `onDay` gets each day with the lowest balance allowed on it. */
export function walkStart(
	days: ChallengeDay[],
	from: number,
	rules: ChallengeRules,
	onDay?: (walk: DayWalk, lowest: number, index: number) => void,
): ChallengeStart {
	const first = rules.startingBalance - rules.lossLimit;
	const isTrailing =
		rules.overall.overallLimitKind === OverallLimitKind.Trailing;
	const cap = riseCap(rules.startingBalance, rules.lossLimit, rules.overall);
	const standing: Standing = { total: 0, rise: 0 };
	for (let index = from; index < days.length; index += 1) {
		const { day, exits } = days[index];
		const tradingDays = index - from + 1;
		const walk = walkDay(rules, standing, exits, tradingDays);
		onDay?.(walk, roundCents(first + standing.rise), index);
		if (walk.outcome)
			return {
				day: days[from].day,
				outcome: walk.outcome,
				endDay: day,
				tradingDays,
			};
		standing.total = walk.total;
		// The day is over, so its end can move the limit for the next day.
		if (isTrailing)
			standing.rise = Math.max(
				standing.rise,
				limitRise([{ day, amount: walk.total }], cap).amount,
			);
	}
	return {
		day: days[from].day,
		outcome: ChallengeOutcome.Unfinished,
		endDay: days[days.length - 1].day,
		tradingDays: days.length - from,
	};
}

/** One start on each trading day. */
export const testChallenge = (days: ChallengeDay[], rules: ChallengeRules) =>
	days.map((_, index) => walkStart(days, index, rules));

export const startsWith = (
	starts: ChallengeStart[],
	outcome: ChallengeOutcome,
) => starts.filter((start) => start.outcome === outcome);

/** The median number of trading days to the target. Null when no start reached it. */
export function usualDays(starts: ChallengeStart[]) {
	const middle = median(
		startsWith(starts, ChallengeOutcome.Target).map(
			({ tradingDays }) => tradingDays,
		),
	);
	return middle === null ? null : Math.round(middle);
}
