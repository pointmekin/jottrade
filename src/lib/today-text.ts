import { formatMoney } from "./currency";
import type { HomeToday } from "./home-today";
import { describePriceAge } from "./open-position";
import { RuleOutcome, type RuleResult } from "./risk-rule-evaluation";
import { formatRuleDay, formatRuleTime, plural } from "./risk-rule-format";

export type TodayText = {
	/** A limit that is reached, or a wait that is not over. */
	warnings: string[];
	/** What is left before a limit. */
	room: string | null;
	/** There is no loss limit to say anything about. */
	needsRules: boolean;
};

function dailyRoom(result: RuleResult, currency: string): string | null {
	if (result.outcome === RuleOutcome.Violated) return null;
	if (result.outcome === RuleOutcome.Unknown || result.limit === null)
		return `Your room left today is unknown. ${result.reason ?? "No limit"}.`;
	const left = result.limit - (result.actual ?? 0);
	return `${formatMoney(left, currency)} left before your daily limit.`;
}

function warningsOf(today: HomeToday, now: number) {
	const { rules } = today;
	if (!rules) return [];
	const { dailyLoss, trades, cooldown } = rules;
	const warnings: string[] = [];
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

/** "Can I still trade?" in one line: a reached limit first, then what is left. */
export function todayText(
	today: HomeToday,
	currency: string,
	now: number,
): TodayText {
	const { rules } = today;
	const warnings = warningsOf(today, now);
	if (rules?.dailyLoss)
		return {
			warnings,
			room: dailyRoom(rules.dailyLoss, currency),
			needsRules: false,
		};
	const left = rules?.trades ? rules.trades.limit - rules.trades.entered : 0;
	return {
		warnings,
		room: left > 0 ? `${plural(left, "trade")} left today.` : null,
		needsRules: true,
	};
}

/** The part of today that the figure leaves out. Null when it counts everything. */
export function leftOutText({ closed, open }: HomeToday): string | null {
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

function openPart({ open }: HomeToday, currency: string, now: number) {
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
): string[] {
	const { closed, rules, dayKey, timezone } = today;
	const version = rules ? ` Rules v${rules.version}.` : "";
	return [
		`Closed today ${formatMoney(closed.result, currency, { signed: true })}, after fees.`,
		...openPart(today, currency, now),
		...(rules ? rulePart(rules) : []),
		`${formatRuleDay(dayKey)}. The day ends at midnight, ${timezone}.${version}`,
	];
}
