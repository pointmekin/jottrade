import { z } from "zod";
import { cashRealizations } from "./analytics";
import { type FormatMoney, roundCents } from "./currency";
import type { RuleTrade } from "./risk-rule-evaluation";
import { plural } from "./risk-rule-format";
import { TradeStatus } from "./trade";
import { positiveDecimal } from "./trade-risk-schema";

/** The limits of a prop challenge. An account without them has none of this on its pages. */
export type PropLimits = {
	startingBalance: string | null;
	overallLossLimit: string | null;
	profitTarget: string | null;
};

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
};

export const LIMIT_ABOVE_BALANCE = {
	path: ["overallLossLimit"],
	message: "Enter a limit that is not more than the starting balance.",
};

export const isLimitInsideBalance = ({
	startingBalance,
	overallLossLimit,
}: Partial<PropLimits>) =>
	!startingBalance ||
	!overallLossLimit ||
	Number(overallLossLimit) <= Number(startingBalance);

export const hasPropLimits = (limits: PropLimits) =>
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
};

const toNumber = (value: string | null) =>
	value === null ? null : Number(value);

/** Null for an account without prop limits. */
export function overallFacts(
	limits: PropLimits,
	trades: RuleTrade[],
): OverallFacts | null {
	if (!hasPropLimits(limits)) return null;
	// Also an exit with a time in the future: the balance counts it, and a loss that is left out shows too much room.
	const realized = trades.flatMap((trade) =>
		cashRealizations({ ...trade, netPnl: trade.netPnl ?? 0 }),
	);
	return {
		startingBalance: toNumber(limits.startingBalance),
		lossLimit: toNumber(limits.overallLossLimit),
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
	};
}

export type OverallRoom =
	| { kind: "room"; room: number }
	| { kind: "reached" }
	/** The trader did not fill in a field of the account. */
	| { kind: "missing"; text: string }
	| { kind: "unknown"; text: string };

/** What is left before the overall loss limit. The limit does not move with the highest balance. */
export function overallRoom({
	startingBalance,
	lossLimit,
	result,
	missingCount,
}: OverallFacts): OverallRoom {
	const missing = [
		startingBalance === null && "the starting balance",
		lossLimit === null && "the overall loss limit",
	].filter(Boolean);
	if (lossLimit === null || startingBalance === null)
		return {
			kind: "missing",
			text: `Your overall room needs ${missing.join(" and ")} of this account.`,
		};
	const room = roundCents(lossLimit + result);
	if (room <= 0) return { kind: "reached" };
	if (missingCount > 0)
		return {
			kind: "unknown",
			text: `Your overall room is unknown. ${plural(missingCount, "closed trade")} ${missingCount === 1 ? "has" : "have"} no result.`,
		};
	return { kind: "room", room };
}

export const OVERALL_REACHED = "Overall loss limit reached.";

/** Where the overall limit is, and how far the target is, for the detail of today. */
export function overallDetail(
	facts: OverallFacts,
	currency: string,
	formatMoney: FormatMoney,
): string[] {
	const { startingBalance, lossLimit, profitTarget, result, missingCount } =
		facts;
	const money = (value: number) => formatMoney(value, currency);
	const lines: string[] = [];
	if (startingBalance !== null && lossLimit !== null)
		lines.push(
			`Overall loss limit ${money(lossLimit)}: a balance of ${money(startingBalance - lossLimit)}. It does not move up with your balance.`,
		);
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
	exit: { netPnl: number | null } | null;
};
type OpenTrades = {
	count: number;
	/** Null when the risk of one of them is unknown. */
	risk: number | null;
};
type OverallText = { text: string; isWarning: boolean };

function closedText(
	room: number,
	currency: string,
	formatMoney: FormatMoney,
): OverallText {
	if (room <= 0)
		return {
			text: "This trade reaches your overall loss limit.",
			isWarning: true,
		};
	return {
		text: `${formatMoney(room, currency)} left overall after this trade.`,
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
): OverallText {
	const found = overallRoom(facts);
	if (found.kind === "reached")
		return { text: OVERALL_REACHED, isWarning: true };
	if (found.kind !== "room") return { text: found.text, isWarning: false };
	const { room } = found;
	if (exit && exit.netPnl !== null)
		return closedText(roundCents(room + exit.netPnl), currency, formatMoney);
	if (!exit && risk !== null)
		return stoppedText(room - risk, open, currency, formatMoney);
	return {
		text: `${formatMoney(room, currency)} left overall before this trade.`,
		isWarning: false,
	};
}
