import { isOverOnlyTogether, type PreviewResult } from "./combined-risk";
import type { FormatMoney } from "./currency";
import {
	RiskRuleKind,
	RuleOutcome,
	type RuleResult,
} from "./risk-rule-evaluation";
import {
	addPricesText,
	formatRuleTime,
	plural,
	RULE_LABEL,
} from "./risk-rule-format";

/** The trader's words for one rule on one trade. */
export const RULE_KEPT_TEXT: Record<RuleOutcome, string> = {
	[RuleOutcome.Pass]: "Kept",
	[RuleOutcome.Violated]: "Broken",
	[RuleOutcome.Unknown]: "Not known",
	[RuleOutcome.NotSet]: "Not set",
};

export const RULE_STATUS_TEXT: Record<RuleOutcome, string> = {
	[RuleOutcome.Pass]: "Pass",
	[RuleOutcome.Violated]: "Violated",
	[RuleOutcome.Unknown]: "Unknown",
	[RuleOutcome.NotSet]: "Not set",
};

/** A trade with no check, or with no rule set, has no rule outcome to show. */
export const RULE_CHECK_GROUP_TEXT: Record<RuleOutcome, string> = {
	...RULE_STATUS_TEXT,
	[RuleOutcome.NotSet]: "Not checked",
};

export const lowerFirst = (text: string) =>
	text.charAt(0).toLowerCase() + text.slice(1);

function cooldownDetail(result: RuleResult, timeZone: string) {
	const losses = `${result.actual} ${result.actual === 1 ? "loss" : "losses"}`;
	const wait = result.until
		? `wait until ${formatRuleTime(result.until, timeZone)}`
		: "no wait";
	return `after ${losses}: ${wait}`;
}

function detailOf(
	result: RuleResult,
	currency: string,
	timeZone: string,
	formatMoney: FormatMoney,
) {
	if (result.reason) return lowerFirst(result.reason);
	const { actual, limit } = result;
	switch (result.kind) {
		case RiskRuleKind.RequiredStop:
			return result.outcome === RuleOutcome.Violated ? "no stop" : "stop set";
		case RiskRuleKind.TradeRiskAmount:
		case RiskRuleKind.DailyLoss:
			return `${formatMoney(actual ?? 0, currency)} of ${formatMoney(limit ?? 0, currency)}`;
		case RiskRuleKind.TradeRiskPercent:
			return `${(actual ?? 0).toFixed(2)}% of ${limit}%`;
		case RiskRuleKind.DailyTradeCount:
		case RiskRuleKind.OpenPositions:
			return `${actual} of ${limit}`;
		case RiskRuleKind.LosingAdd:
			return result.outcome === RuleOutcome.Violated
				? addPricesText(result)
				: "not an add to a loss";
		case RiskRuleKind.Cooldown:
			return cooldownDetail(result, timeZone);
	}
}

export const ruleLineOf = (
	result: RuleResult,
	currency: string,
	timeZone: string,
	formatMoney: FormatMoney,
) =>
	`${RULE_LABEL[result.kind]}: ${detailOf(result, currency, timeZone, formatMoney)}`;

const percent = (value: number | null) => `${(value ?? 0).toFixed(2)}%`;

/** "Risk is 2.75% with your open trade", after the value of this trade alone when that is over too. */
function riskText(
	{ actual, together }: PreviewResult,
	format: (value: number | null) => string,
) {
	if (!together) return `Risk is ${format(actual)}`;
	const open = together.openCount === 1 ? "open trade" : "open trades";
	const sum = `${format(together.actual)} with your ${open}`;
	return together.isStored
		? `Risk is ${format(actual)}, ${sum}`
		: `Risk is ${sum}`;
}

/** The rule in the trader's words, with the value and its limit: "This is trade 5 today, limit 4". */
export function ruleSentenceOf(
	result: PreviewResult,
	currency: string,
	timeZone: string,
	formatMoney: FormatMoney,
) {
	const { kind, actual, limit } = result;
	if (result.reason)
		return `${RULE_LABEL[kind]} not checked: ${lowerFirst(result.reason)}`;
	const money = (value: number | null) => formatMoney(value ?? 0, currency);
	switch (kind) {
		case RiskRuleKind.RequiredStop:
			return result.outcome === RuleOutcome.Violated
				? "This trade has no stop, and your rule needs one"
				: "This trade has a stop, as your rule needs";
		case RiskRuleKind.TradeRiskAmount:
			return `${riskText(result, money)}, limit ${money(limit)}`;
		case RiskRuleKind.TradeRiskPercent:
			return `${riskText(result, percent)}, limit ${limit}%`;
		case RiskRuleKind.DailyLoss:
			return `Loss today is ${money(actual)}, limit ${money(limit)}`;
		case RiskRuleKind.DailyTradeCount:
			return `This is trade ${actual} today, limit ${limit}`;
		case RiskRuleKind.Cooldown:
			return `Cooldown ${cooldownDetail(result, timeZone)}`;
		case RiskRuleKind.LosingAdd:
			return result.outcome === RuleOutcome.Violated
				? `This adds to a losing trade: ${addPricesText(result)}`
				: "This does not add to a losing trade";
		case RiskRuleKind.OpenPositions:
			return `This is open position ${actual} for this symbol and side, limit ${limit}`;
	}
}

/** One sentence for the kept rules, or null when no rule is kept. */
export function keptRulesText(outcomes: RuleResult[]) {
	const set = setOutcomes(outcomes);
	const kept = set.filter((item) => item.outcome === RuleOutcome.Pass).length;
	if (!kept) return null;
	const isAll = kept === set.length;
	if (kept === 1) return `${isAll ? "Your" : "The other"} rule is fine.`;
	return `${isAll ? "All" : "The other"} ${kept} rules are fine.`;
}

/** The count is the one that the server stores, so a sum with open trades gets its own words. */
export function logButtonText(broken: PreviewResult[]) {
	if (!broken.length) return "Log trade";
	if (broken.some(isOverOnlyTogether))
		return `Log anyway, over your ${broken.length === 1 ? "limit" : "limits"}`;
	return `Log anyway, breaks ${plural(broken.length, "rule")}`;
}

export const setOutcomes = (outcomes: RuleResult[]) =>
	outcomes.filter((result) => result.outcome !== RuleOutcome.NotSet);

export const ruleOutcomeText = (
	outcomes: RuleResult[],
	currency: string,
	timeZone: string,
	formatMoney: FormatMoney,
) =>
	setOutcomes(outcomes)
		.map(
			(result) =>
				`${ruleLineOf(result, currency, timeZone, formatMoney)} · ${RULE_STATUS_TEXT[result.outcome]}`,
		)
		.join("\n");
