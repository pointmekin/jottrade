import type { FormatMoney } from "./currency";
import type { HomeToday } from "./home-today";
import { describePriceAge } from "./open-position";
import {
	lowestBalanceText,
	OVERALL_REACHED,
	type OverallRoom,
	overallDetail,
	overallRoom,
} from "./prop-limits";
import { RuleOutcome, type RuleResult } from "./risk-rule-evaluation";
import { formatRuleDay, formatRuleTime, plural } from "./risk-rule-format";
import { dayEndText } from "./trading-day";

export type TodayText = {
	/** A limit that is reached, or a wait that is not over. */
	warnings: string[];
	/** What is left before a limit. */
	room: string | null;
	/** Why the overall room is what it is, for a limit that moves. */
	reason: string | null;
	/** There is no daily loss limit to say anything about. */
	needsRules: boolean;
	/** A field of the account that the overall room needs. */
	missing: string | null;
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

/** The daily room as a number, or why there is none. Null without a limit, or when it is reached. */
function dailyRoom(result: RuleResult | null | undefined) {
	if (!result || result.outcome === RuleOutcome.Violated) return null;
	if (result.outcome === RuleOutcome.Unknown || result.limit === null)
		return `Your room left today is unknown. ${result.reason ?? "No limit"}.`;
	return result.limit - (result.actual ?? 0);
}

function roomText(
	daily: ReturnType<typeof dailyRoom>,
	overall: OverallRoom | null,
	money: (value: number) => string,
) {
	const parts: string[] = [];
	const total = overall?.kind === "room" ? money(overall.room) : null;
	if (typeof daily === "number" && total)
		return [`${money(daily)} left today, ${total} overall.`];
	if (typeof daily === "number")
		parts.push(`${money(daily)} left before your daily limit.`);
	else if (daily) parts.push(daily);
	if (total) parts.push(`${total} left overall.`);
	if (overall?.kind === "unknown") parts.push(overall.text);
	return parts;
}

/** "Can I still trade?" in one line: a reached limit first, then what is left. */
export function todayText(
	today: HomeToday,
	currency: string,
	now: number,
	formatMoney: FormatMoney,
): TodayText {
	const { rules } = today;
	const overall = today.overall && overallRoom(today.overall);
	const warnings = warningsOf(today, now);
	const needsRules = !rules?.dailyLoss;
	const missing = overall?.kind === "missing" ? overall.text : null;
	const reason =
		today.overall && lowestBalanceText(today.overall, currency, formatMoney);
	// The challenge is over, so any room left today would say the opposite.
	if (overall?.kind === "reached")
		return { warnings, room: null, reason, needsRules, missing };
	const parts = roomText(dailyRoom(rules?.dailyLoss), overall, (value) =>
		formatMoney(value, currency),
	);
	const left = rules?.trades ? rules.trades.limit - rules.trades.entered : 0;
	if (needsRules && left > 0)
		parts.unshift(`${plural(left, "trade")} left today.`);
	return {
		warnings,
		room: parts.join(" ") || null,
		reason,
		needsRules,
		missing,
	};
}

/** True when the page shows what is left before a loss limit. */
export const hasLossRoom = ({ rules, overall }: HomeToday) =>
	Boolean(rules?.dailyLoss || overall?.lossLimit);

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
