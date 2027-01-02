import type { FormatMoney } from "./currency";
import type { HomeToday } from "./home-today";
import { describePriceAge } from "./open-position";
import {
	lowestBalanceText,
	OVERALL_REACHED,
	overallDetail,
	overallRoom,
} from "./prop-limits";
import { RuleOutcome, type RuleResult } from "./risk-rule-evaluation";
import { formatRuleDay, formatRuleTime, plural } from "./risk-rule-format";
import type { RuleToday } from "./rule-today";
import { dayEndText } from "./trading-day";

export type TodayText = {
	/** A limit that is reached, or a wait that is not over. */
	warnings: string[];
	/** What is left before each limit, as a number. */
	limits: LimitLeft[];
	/** Why there is no number for a limit. */
	unknown: string | null;
	/** Why the overall room is what it is, for a limit that moves. */
	reason: string | null;
	/** There is no daily loss limit to say anything about. */
	needsRules: boolean;
	/** A field of the account that the overall room needs. */
	missing: string | null;
};

/** One limit for a meter. */
export type LimitLeft = {
	name: string;
	/** "$180.00 left", or "1 of 3" for a limit that counts trades. */
	left: string;
	/** The part that is used, from 0 to 1. */
	used: number;
	/** For a limit that counts trades: one step for each. */
	steps?: number;
};

export function warningsOf({ rules, overall }: HomeToday, now: number) {
	const warnings: string[] = [];
	if (overall && overallRoom(overall).kind === "reached")
		warnings.push(OVERALL_REACHED);
	if (!rules) return warnings;
	const { dailyLoss, trades, cooldown } = rules;
	if (dailyLoss?.outcome === RuleOutcome.Violated)
		warnings.push("Daily loss limit reached.");
	if (trades && trades.entered >= trades.limit)
		warnings.push("Trade limit reached.");
	if (cooldown?.until && Date.parse(cooldown.until) > now)
		warnings.push(
			`Resting until ${formatRuleTime(cooldown.until, rules.timezone)}.`,
		);
	return warnings;
}

const usedShare = (room: number, limit: number) =>
	Math.min(1, Math.max(0, 1 - room / limit));

function dailyLimit(
	result: RuleResult | null | undefined,
	money: (value: number) => string,
): { limit?: LimitLeft; unknown?: string } {
	if (!result || result.outcome === RuleOutcome.Violated) return {};
	if (result.outcome === RuleOutcome.Unknown || result.limit === null)
		return {
			unknown: `Your room left today is unknown. ${result.reason ?? "No limit"}.`,
		};
	const room = result.limit - (result.actual ?? 0);
	return {
		limit: {
			name: "Daily loss limit",
			left: `${money(room)} left`,
			used: usedShare(room, result.limit),
		},
	};
}

function tradeLimit(trades: RuleToday["trades"] | undefined): LimitLeft[] {
	if (!trades || trades.entered >= trades.limit) return [];
	return [
		{
			name: "Trades today",
			left: `${trades.entered} of ${trades.limit}`,
			used: trades.entered / trades.limit,
			steps: trades.limit,
		},
	];
}

/** "Can I still trade?": a reached limit first, then what is left of each limit. */
export function todayText(
	today: HomeToday,
	currency: string,
	now: number,
	formatMoney: FormatMoney,
): TodayText {
	const { rules } = today;
	const overall = today.overall && overallRoom(today.overall);
	const text = {
		warnings: warningsOf(today, now),
		limits: [],
		unknown: null,
		reason:
			today.overall && lowestBalanceText(today.overall, currency, formatMoney),
		needsRules: !rules?.dailyLoss,
		missing: overall?.kind === "missing" ? overall.text : null,
	};
	// The challenge is over, so any room left today would say the opposite.
	if (overall?.kind === "reached") return text;
	const money = (value: number) => formatMoney(value, currency);
	const daily = dailyLimit(rules?.dailyLoss, money);
	const limits = [...(daily.limit ? [daily.limit] : [])];
	if (overall?.kind === "room")
		limits.push({
			name: "Overall loss limit",
			left: `${money(overall.room)} left`,
			used: usedShare(overall.room, today.overall?.lossLimit ?? overall.room),
		});
	limits.push(...tradeLimit(rules?.trades));
	const unknown = [
		daily.unknown,
		overall?.kind === "unknown" && overall.text,
	].filter(Boolean);
	return { ...text, limits, unknown: unknown.join(" ") || null };
}

/** True when today goes before the period: a trade closed, or a limit or a wait says stop. */
export const isTodayFirst = (today: HomeToday, now: number) =>
	today.closed.count > 0 || warningsOf(today, now).length > 0;

/** True when the page shows what is left before a loss limit. */
export const hasLossRoom = ({ rules, overall }: HomeToday) =>
	Boolean(rules?.dailyLoss || overall?.lossLimit);

/** Nothing closed today and no open trade has a price, so there is no figure to show. */
export const hasNoResult = ({
	closed,
	open,
}: Pick<HomeToday, "closed" | "open">) =>
	closed.count === 0 && open.pricedCount === 0;

/** The part of today that the figure leaves out. Null when it counts everything. */
export function leftOutText({
	closed,
	open,
}: Pick<HomeToday, "closed" | "open">): string | null {
	const parts: string[] = [];
	const unpriced = open.count - open.pricedCount;
	if (unpriced > 0)
		parts.push(`${plural(unpriced, "open trade")} without a price`);
	if (closed.missingCount > 0)
		parts.push(
			`${plural(closed.missingCount, "closed trade")} without a result`,
		);
	return parts.length ? `Leaves out ${parts.join(" and ")}.` : null;
}

function openPart(
	{ open }: HomeToday,
	currency: string,
	now: number,
	formatMoney: FormatMoney,
) {
	if (open.pricedCount === 0) return [];
	const age = open.readAt && describePriceAge(open.readAt, now);
	const from = age ? `, from prices ${age}` : "";
	return [
		`Open now ${formatMoney(open.result, currency, { signed: true })}, before fees and swap${from}.`,
	];
}

function rulePart(rules: NonNullable<HomeToday["rules"]>) {
	const { trades, cooldown } = rules;
	const lines: string[] = [];
	if (trades)
		lines.push(
			`${trades.entered} of ${plural(trades.limit, "trade")} opened today.`,
		);
	if (cooldown?.limit)
		lines.push(
			`Your rule after ${plural(cooldown.actual ?? 0, "loss", "losses")} in a row: wait ${cooldown.limit} min.`,
		);
	if (cooldown?.reason) lines.push(`The wait is unknown. ${cooldown.reason}.`);
	return lines;
}

/** What is behind the figure of today, one fact for each line. */
export function todayDetail(
	today: HomeToday,
	currency: string,
	now: number,
	formatMoney: FormatMoney,
): string[] {
	const { closed, rules, overall, dayKey, timezone, dayEndsAt } = today;
	const version = rules ? ` Rules v${rules.version}.` : "";
	return [
		`Closed today ${formatMoney(closed.result, currency, { signed: true })}, after fees.`,
		...openPart(today, currency, now, formatMoney),
		...(rules ? rulePart(rules) : []),
		...(overall ? overallDetail(overall, currency, formatMoney) : []),
		`${formatRuleDay(dayKey)}. The day ends at ${dayEndText(dayEndsAt)}, ${timezone}.${version}`,
	];
}
