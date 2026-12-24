import type { ComplianceHistory } from "./risk-rule-compliance";
import {
	buildRuleContext,
	cooldown,
	dailyLoss,
	type RuleEntry,
	type RuleResult,
} from "./risk-rule-evaluation";
import { hasRiskRules } from "./risk-rules";

export type RuleToday = {
	version: number;
	timezone: string;
	dayKey: string;
	dailyLoss: RuleResult | null;
	trades: { limit: number; entered: number } | null;
	cooldown: RuleResult | null;
};

export function evaluateToday(
	history: ComplianceHistory,
	now: Date,
): RuleToday | null {
	const context = buildRuleContext(history, now);
	const { version, dayKey } = context;
	if (!version || !dayKey || !hasRiskRules(version.rules)) return null;
	const { rules } = version;
	const entry: RuleEntry = { entryDate: now, plan: null, exit: null };
	return {
		version: version.version,
		timezone: version.timezone,
		dayKey,
		dailyLoss: rules.dailyLoss ? dailyLoss(rules, context, entry) : null,
		trades: rules.maxTradesPerDay
			? { limit: rules.maxTradesPerDay, entered: context.enteredCount }
			: null,
		cooldown: rules.cooldown ? cooldown(rules, context, entry) : null,
	};
}
