import {
	ChallengeOutcome,
	type ChallengeRules,
	type ChallengeStart,
	MIN_CHALLENGE_DAYS,
	startsWith,
	usualDays,
} from "./challenge-test";
import { dayText } from "./insight-text";
import { OverallLimitKind, riseCap } from "./overall-limit";
import { limitText } from "./prop-limits";
import { plural } from "./risk-rule-format";
import { DailyLossUnit } from "./risk-rules";
import { UTC_DAY } from "./trading-day";

type Format = (value: number) => string;

/** "Nov 3", with the year only when it is not this year. */
export const dayLabel = (day: string) =>
	dayText(new Date(`${day}T00:00:00Z`), UTC_DAY);

/** The order on the page, and the name of each group of starts. */
export const OUTCOME_LABEL: Record<ChallengeOutcome, string> = {
	[ChallengeOutcome.Target]: "Reached the target",
	[ChallengeOutcome.DailyLimit]: "Hit the daily limit",
	[ChallengeOutcome.OverallLimit]: "Hit the overall limit",
	[ChallengeOutcome.Unfinished]: "Not finished",
	[ChallengeOutcome.Unknown]: "Not known",
};

const OTHER_TEXT: [ChallengeOutcome, (count: number) => string][] = [
	[ChallengeOutcome.DailyLimit, (count) => `${count} hit the daily limit.`],
	[ChallengeOutcome.OverallLimit, (count) => `${count} hit the overall limit.`],
	[
		ChallengeOutcome.Unfinished,
		(count) => `${count} ${count === 1 ? "was" : "were"} not finished.`,
	],
	[
		ChallengeOutcome.Unknown,
		(count) =>
			`${count} cannot be known, because a closed trade has no result.`,
	],
];

/** The counts: first the starts that reached the target, then the others. */
export function countText(starts: ChallengeStart[]) {
	const reached = startsWith(starts, ChallengeOutcome.Target).length;
	return {
		reached: `${reached} of ${plural(starts.length, "start")} reached the target.`,
		others: OTHER_TEXT.flatMap(([outcome, text]) => {
			const count = startsWith(starts, outcome).length;
			return count ? [text(count)] : [];
		}).join(" "),
	};
}

export function usualDaysText(starts: ChallengeStart[]) {
	const days = usualDays(starts);
	return (
		days && `Usual time to the target: ${plural(days, "trading day")} (median).`
	);
}

export const fewDaysText = (count: number) =>
	`${count === 0 ? "No trading days" : plural(count, "trading day")} to use. This needs ${MIN_CHALLENGE_DAYS}, so it gives no counts.`;

function dailyText({ dailyLoss }: ChallengeRules, money: Format) {
	if (!dailyLoss) return "No daily loss limit.";
	const value = Number(dailyLoss.value);
	return dailyLoss.unit === DailyLossUnit.Amount
		? `Daily loss limit ${money(value)}.`
		: `Daily loss limit ${value}% of the balance at the start of the day.`;
}

/** The limits that the counts are about, with the kind of the overall limit. */
export function rulesText(rules: ChallengeRules, money: Format): string[] {
	const { startingBalance, lossLimit, target, minDays, overall } = rules;
	const isTrailing = overall.overallLimitKind === OverallLimitKind.Trailing;
	const wait = minDays > 1 ? `, after ${minDays} or more trading days` : "";
	return [
		...limitText(
			{
				startingBalance,
				lossLimit,
				trail: isTrailing
					? { cap: riseCap(startingBalance, lossLimit, overall) }
					: null,
			},
			money,
		),
		dailyText(rules, money),
		`Profit target ${money(target)}${wait}.`,
	];
}

export const FIRM_NOTE =
	"JotTrade cannot promise the result of a firm. Each firm has its own rules and its own way to count.";

export const SHARED_DAYS_NOTE =
	"Starts share the same days, so they are not separate tests. One good or bad week counts in many of them.";

/** What the counts leave out. */
export const CHALLENGE_LIMITS = [
	"It counts closed trades, in the order that they closed. It does not see the open profit or loss during a day, which can reach a limit first.",
	"Each trade keeps the size that you traded. Another size gives other results.",
	"Results are after fees. Deposits, withdrawals and adjustments do not count.",
	"A trading day is a day on which you closed a trade or a part of one. A firm can count the day that you opened it.",
	"A trade that was open on the first day counts on the day that it closed.",
	"At the target, it stops. A firm can ask for more, such as a second phase or a best day rule.",
];

/** "ended Nov 9 after 5 trading days" */
export const startText = ({ outcome, endDay, tradingDays }: ChallengeStart) =>
	`${outcome === ChallengeOutcome.Unfinished ? "not finished on" : "ended"} ${dayLabel(endDay)}, ${plural(tradingDays, "trading day")}`;

/** Why the start ended, in the numbers of its last day. */
export function endText(
	{ outcome, endDay, tradingDays }: ChallengeStart,
	last: {
		dayResult: number;
		dailyLimit: number | null;
		balance: number;
		lowest: number;
	},
	rules: ChallengeRules,
	money: Format,
): string {
	const day = dayLabel(endDay);
	const target = money(rules.startingBalance + rules.target);
	const balance = money(last.balance);
	if (outcome === ChallengeOutcome.Target)
		return `On ${day} the balance was ${balance}. The target was ${target}.`;
	if (outcome === ChallengeOutcome.OverallLimit)
		return `On ${day} the balance was ${balance}. The lowest balance allowed was ${money(last.lowest)}.`;
	if (outcome === ChallengeOutcome.DailyLimit)
		return `On ${day} the loss of the day was ${money(-last.dayResult)}. The daily limit was ${money(last.dailyLimit ?? 0)}.`;
	if (outcome === ChallengeOutcome.Unknown)
		return `A trade that closed on ${day} has no result, so nobody can say how this start ends.`;
	const text = `The days stop on ${day}, at a balance of ${balance}. The target was ${target}`;
	return last.balance >= rules.startingBalance + rules.target
		? `${text}, but this start has ${tradingDays} of the ${rules.minDays} trading days that it needs.`
		: `${text}.`;
}
