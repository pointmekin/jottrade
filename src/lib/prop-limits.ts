import { z } from "zod";
import { cashRealizations } from "./analytics";
import { type FormatMoney, roundCents } from "./currency";
import {
	addByDay,
	type DayResult,
	dayResults,
	type LimitRise,
	limitRise,
	OverallLimitKind,
	type OverallLimitRule,
	OverallLimitStop,
	riseCap,
	roomLeft,
	totalOf,
} from "./overall-limit";
import type { RuleTrade } from "./risk-rule-evaluation";
import { plural } from "./risk-rule-format";
import { TradeStatus } from "./trade";
import { positiveDecimal } from "./trade-risk-schema";
import { type DayClock, tradingDay } from "./trading-day";

/** The limits of a prop challenge. An account without them has none of this on its pages. */
export type PropLimits = {
	startingBalance: string | null;
	overallLossLimit: string | null;
	profitTarget: string | null;
} & OverallLimitRule;

const optionalAmount = z
	.union([positiveDecimal, z.literal("")])
	.nullable()
	.transform((value) => value || null)
	.optional();

/** An empty value clears the limit. */
export const propLimitsShape = {
	startingBalance: optionalAmount,
	overallLossLimit: optionalAmount,
	profitTarget: optionalAmount,
	overallLimitKind: z.enum(OverallLimitKind).optional(),
	overallLimitStop: z
		.union([z.enum(OverallLimitStop), z.literal("")])
		.nullable()
		.optional(),
	overallLimitStopBalance: optionalAmount,
};

export const LIMIT_ABOVE_BALANCE = {
	path: ["overallLossLimit"],
	message: "Enter a limit that is not more than the starting balance.",
};

export const isLimitInsideBalance = ({
	startingBalance,
	overallLossLimit,
}: Partial<Pick<PropLimits, "startingBalance" | "overallLossLimit">>) =>
	!startingBalance ||
	!overallLossLimit ||
	Number(overallLossLimit) <= Number(startingBalance);

export const hasPropLimits = (
	limits: Pick<
		PropLimits,
		"startingBalance" | "overallLossLimit" | "profitTarget"
	>,
) =>
	Boolean(
		limits.startingBalance || limits.overallLossLimit || limits.profitTarget,
	);

/** The limits, and the result of every closed trade of the account. */
export type OverallFacts = {
	startingBalance: number | null;
	lossLimit: number | null;
	profitTarget: number | null;
	result: number;
	/** The closed trades that `result` leaves out, because they have no result. */
	missingCount: number;
	/** Null for a fixed limit. */
	trail: Trail | null;
};

/** What moves the lowest balance allowed up. */
export type Trail = {
	/** The most that it can move. Null when it never stops. */
	cap: number | null;
	/** Each day with a result, also today and later. */
	days: DayResult[];
	today: string;
	clock: DayClock;
};

const toNumber = (value: string | null) =>
	value === null ? null : Number(value);

/** Null for an account without prop limits. */
export function overallFacts(
	limits: PropLimits,
	trades: RuleTrade[],
	{ clock, now }: { clock: DayClock; now: Date },
): OverallFacts | null {
	if (!hasPropLimits(limits)) return null;
	// Also an exit with a time in the future: the balance counts it, and a loss that is left out shows too much room.
	const realized = trades.flatMap((trade) =>
		cashRealizations({ ...trade, netPnl: trade.netPnl ?? 0 }),
	);
	const startingBalance = toNumber(limits.startingBalance);
	const lossLimit = toNumber(limits.overallLossLimit);
	const isTrailing =
		limits.overallLimitKind === OverallLimitKind.Trailing &&
		startingBalance !== null &&
		lossLimit !== null;
	return {
		startingBalance,
		lossLimit,
		profitTarget: toNumber(limits.profitTarget),
		result: roundCents(
			realized.reduce((total, { amount }) => total + amount, 0),
		),
		missingCount: trades.filter(
			(trade) =>
				trade.status === TradeStatus.Closed &&
				trade.netPnl === null &&
				!trade.realizations,
		).length,
		trail: isTrailing
			? {
					cap: riseCap(startingBalance, lossLimit, limits),
					days: dayResults(realized, clock),
					today: tradingDay(now, clock),
					clock,
				}
			: null,
	};
}

/** A day moves the limit when it is over, so the results of today count tomorrow. */
function riseOf({ trail }: OverallFacts): LimitRise {
	if (!trail) return { amount: 0, day: null };
	return limitRise(
		trail.days.filter(({ day }) => day < trail.today),
		trail.cap,
	);
}

export type OverallRoom =
	| { kind: "room"; room: number }
	| { kind: "reached" }
	/** The trader did not fill in a field of the account. */
	| { kind: "missing"; text: string }
	| { kind: "unknown"; text: string };

/** What is left before the overall loss limit. Each page and each tool that shows or uses the room reads it here. */
export function overallRoom(facts: OverallFacts): OverallRoom {
	const { startingBalance, lossLimit, result, missingCount } = facts;
	const missing = [
		startingBalance === null && "the starting balance",
		lossLimit === null && "the overall loss limit",
	].filter(Boolean);
	if (lossLimit === null || startingBalance === null)
		return {
			kind: "missing",
			text: `Your overall room needs ${missing.join(" and ")} of this account.`,
		};
	const room = facts.trail
		? roomLeft(lossLimit, totalOf(facts.trail.days), riseOf(facts).amount)
		: roomLeft(lossLimit, result);
	if (room <= 0) return { kind: "reached" };
	if (missingCount > 0)
		return {
			kind: "unknown",
			text: `Your overall room is unknown. ${plural(missingCount, "closed trade")} ${missingCount === 1 ? "has" : "have"} no result.`,
		};
	return { kind: "room", room };
}

export const OVERALL_REACHED = "Overall loss limit reached.";

export const TRAILING_NOTE =
	"JotTrade counts closed trades at the end of the day. A firm that follows open profit can be stricter.";

const DAY_NAME = new Intl.DateTimeFormat("en-GB", {
	timeZone: "UTC",
	day: "numeric",
	month: "short",
});

function dayName(day: string, today: string) {
	const name = DAY_NAME.format(new Date(`${day}T00:00:00Z`));
	const year = day.slice(0, 4);
	return year === today.slice(0, 4) ? name : `${name} ${year}`;
}

/** The lowest balance allowed of a limit that moves. Null for a fixed limit, and when a fact is unknown. */
export function lowestBalance(facts: OverallFacts) {
	const { startingBalance, lossLimit, trail, missingCount } = facts;
	if (
		!trail ||
		startingBalance === null ||
		lossLimit === null ||
		missingCount > 0
	)
		return null;
	const { amount, day } = riseOf(facts);
	return {
		balance: roundCents(startingBalance - lossLimit + amount),
		day,
		isStopped: trail.cap !== null && amount >= trail.cap,
	};
}

/** Why the room is what it is: the lowest balance allowed, and the day that moved it there. */
export function lowestBalanceText(
	facts: OverallFacts,
	currency: string,
	formatMoney: FormatMoney,
): string | null {
	const lowest = lowestBalance(facts);
	if (!lowest || !facts.trail || facts.startingBalance === null) return null;
	const text = `The lowest balance allowed is ${formatMoney(lowest.balance, currency)}`;
	if (lowest.day === null && lowest.isStopped) return `${text}.`;
	if (lowest.day === null)
		return `${text}. It moves up after a day that ends above ${formatMoney(facts.startingBalance, currency)}.`;
	const day = dayName(lowest.day, facts.trail.today);
	return lowest.isStopped
		? `${text}. It stopped there after your day end on ${day}.`
		: `${text}, from your best day end on ${day}.`;
}

/** Which kind of limit it is, and where it is. Empty when a part is missing. */
export function limitText(
	{
		startingBalance,
		lossLimit,
		trail,
	}: Pick<OverallFacts, "startingBalance" | "lossLimit"> & {
		trail: Pick<Trail, "cap"> | null;
	},
	money: (value: number) => string,
) {
	if (startingBalance === null || lossLimit === null) return [];
	const first = startingBalance - lossLimit;
	if (!trail)
		return [
			`Overall loss limit ${money(lossLimit)}: a balance of ${money(first)}. It does not move up with your balance.`,
		];
	const stop =
		trail.cap === null
			? "It has no balance where it stops."
			: `It stops at ${money(roundCents(first + trail.cap))}.`;
	return [
		`Overall loss limit ${money(lossLimit)}. It moves up at the end of each day. ${stop} ${TRAILING_NOTE}`,
	];
}

/** Where the overall limit is, and how far the target is, for the detail of today. */
export function overallDetail(
	facts: OverallFacts,
	currency: string,
	formatMoney: FormatMoney,
): string[] {
	const { profitTarget, result, missingCount } = facts;
	const money = (value: number) => formatMoney(value, currency);
	const lines = limitText(facts, money);
	if (profitTarget !== null && missingCount > 0)
		lines.push(
			`Profit target ${money(profitTarget)}: unknown, because a closed trade has no result.`,
		);
	else if (profitTarget !== null)
		lines.push(
			result >= profitTarget
				? `Profit target ${money(profitTarget)} reached by closed trades.`
				: `Profit target ${money(profitTarget)}: ${money(profitTarget - result)} to go, by closed trades.`,
		);
	return lines;
}

type LoggedTrade = {
	/** Null when the risk is unknown. */
	risk: number | null;
	/** Set for a trade that is logged as closed. A null `netPnl` is unknown. */
	exit: { at: Date; netPnl: number | null } | null;
};
type OpenTrades = {
	count: number;
	/** Null when the risk of one of them is unknown. */
	risk: number | null;
};
type OverallText = { text: string; isWarning: boolean };
type OverallAfterTrade = OverallText & {
	/** The lowest balance allowed that the text counts with. Null for a fixed limit. */
	reason: string | null;
};

/** An exit on an earlier day can also move the limit up, so the room is worked out again. */
function factsAfterExit(
	facts: OverallFacts,
	{ at, netPnl }: { at: Date; netPnl: number },
): OverallFacts {
	const { trail } = facts;
	return {
		...facts,
		result: facts.result + netPnl,
		trail: trail && {
			...trail,
			days: addByDay([
				...trail.days,
				{ day: tradingDay(at, trail.clock), amount: netPnl },
			]),
		},
	};
}

function closedText(
	after: OverallRoom,
	currency: string,
	formatMoney: FormatMoney,
): OverallText {
	if (after.kind !== "room")
		return {
			text: "This trade reaches your overall loss limit.",
			isWarning: true,
		};
	return {
		text: `${formatMoney(after.room, currency)} left overall after this trade.`,
		isWarning: false,
	};
}

function stoppedText(
	room: number,
	{ count, risk }: OpenTrades,
	currency: string,
	formatMoney: FormatMoney,
): OverallText {
	const others = count === 1 ? "your open trade" : "your open trades";
	const when = risk
		? `if this trade and ${others} stop out.`
		: "if this trade stops out.";
	const note =
		risk === null ? ` That leaves out ${others}, with an unknown risk.` : "";
	const after = roundCents(room - (risk ?? 0));
	if (after <= 0)
		return {
			text: `You reach your overall loss limit ${when}${note}`,
			isWarning: true,
		};
	return {
		text: `${formatMoney(after, currency)} left overall ${when}${note}`,
		isWarning: false,
	};
}

/**
 * The overall room after a new trade: with its result when it is closed, else
 * when it and every open trade stop out.
 */
export function overallAfterTrade(
	facts: OverallFacts,
	{ risk, exit }: LoggedTrade,
	open: OpenTrades,
	currency: string,
	formatMoney: FormatMoney,
): OverallAfterTrade {
	const found = overallRoom(facts);
	const reason = lowestBalanceText(facts, currency, formatMoney);
	if (found.kind === "reached")
		return { text: OVERALL_REACHED, isWarning: true, reason };
	if (found.kind !== "room")
		return { text: found.text, isWarning: false, reason };
	const { room } = found;
	// A limit that moves needs the day of the exit, and a date that the trader still types has none.
	const hasDay = !facts.trail || !Number.isNaN(exit?.at.getTime());
	if (exit && exit.netPnl !== null && hasDay) {
		const after = factsAfterExit(facts, { at: exit.at, netPnl: exit.netPnl });
		return {
			...closedText(overallRoom(after), currency, formatMoney),
			reason: lowestBalanceText(after, currency, formatMoney),
		};
	}
	if (!exit && risk !== null)
		return {
			...stoppedText(room - risk, open, currency, formatMoney),
			reason,
		};
	return {
		text: `${formatMoney(room, currency)} left overall before this trade.`,
		isWarning: false,
		reason,
	};
}
