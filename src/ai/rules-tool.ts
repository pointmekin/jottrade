import {
	countClosed,
	JOURNAL_TEXT,
	known,
	missingResults,
	tradeCount,
} from "@/ai/answer";
import type { AiConnection } from "@/ai/connections";
import { resolveQuestion, type ScopeQuestion } from "@/ai/question";
import { loadRuleInsights } from "@/db/rule-insights";
import { formatMoney } from "@/lib/currency";
import type { RuleTally, RuleViolation } from "@/lib/risk-rule-compliance";
import { RiskRuleKind, RuleOutcome } from "@/lib/risk-rule-evaluation";
import { RULE_LABEL } from "@/lib/risk-rule-format";
import { RULES_DISCLAIMER } from "@/lib/risk-rules";
import { ruleLineOf } from "@/lib/rule-check-text";
import { ruleLimitText } from "@/lib/rule-limit";

const MOST_BREAKS = 20;

type Insights = NonNullable<Awaited<ReturnType<typeof loadRuleInsights>>>;

function tallyFacts(
	{ kind, pass, violated, unknown, unit }: RuleTally,
	{ violatedPnl }: Insights,
) {
	const checked = pass + violated;
	return {
		checkedFor: `Each ${unit}`,
		kept: pass,
		broken: violated,
		notKnown: unknown,
		keptPercent: known(checked > 0 ? Math.round((pass / checked) * 100) : null),
		...(violated > 0 && {
			resultOfClosedTradesThatBrokeIt: known(violatedPnl[kind] ?? null),
		}),
	};
}

/** Null for a rule without a limit now and without a check in the period. */
function ruleRow(kind: RiskRuleKind, insights: Insights, currency: string) {
	const { currentRules, tallies } = insights;
	const limit = ruleLimitText(kind, currentRules, currency, formatMoney);
	const tally = tallies.find((each) => each.kind === kind);
	if (!tally && !limit) return null;
	return {
		rule: RULE_LABEL[kind],
		limitNow: limit ?? "Not set now",
		...(tally
			? tallyFacts(tally, insights)
			: { checks: "Nothing to check in this period." }),
	};
}

const breakFacts = (violation: RuleViolation, currency: string) => ({
	day: violation.dayKey,
	timeZone: violation.timezone,
	rule: ruleLineOf(
		{
			...violation,
			outcome: RuleOutcome.Violated,
			until: null,
			reason:
				violation.kind === RiskRuleKind.Cooldown
					? `Entry inside the ${violation.limit} min wait`
					: null,
		},
		currency,
		violation.timezone,
		formatMoney,
	),
	trades: violation.sourceTradeIds.slice(0, MOST_BREAKS),
});

function ruleResults(insights: Insights, currency: string) {
	const rules = Object.values(RiskRuleKind)
		.map((kind) => ruleRow(kind, insights, currency))
		.filter((row) => row !== null);
	if (rules.length === 0) return null;
	const { violations, days } = insights;
	const daysWith = (outcome: RuleOutcome) =>
		days.filter((day) => day.outcome === outcome).length;
	const notShown = violations.length - MOST_BREAKS;
	return {
		rules,
		days: {
			checked: days.length,
			allKept: daysWith(RuleOutcome.Pass),
			withBreak: daysWith(RuleOutcome.Violated),
			notKnown: daysWith(RuleOutcome.Unknown),
		},
		newestBreaks: violations
			.slice(0, MOST_BREAKS)
			.map((violation) => breakFacts(violation, currency)),
		...(notShown > 0 && { breaksNotShown: notShown }),
	};
}

/** The checks of the Rules page. They read the account and the period only. */
export async function getRuleResults(
	connection: AiConnection,
	question: Omit<ScopeQuestion, "symbol" | "side">,
) {
	const { userId } = connection;
	const { account, scope, facts } = await resolveQuestion(connection, question);
	const [insights, { closed, withoutResult }] = await Promise.all([
		loadRuleInsights(userId, scope),
		countClosed(userId, scope),
	]);
	const results = insights && ruleResults(insights, account.currency);
	return {
		...facts,
		filters: "None",
		...tradeCount(closed),
		...missingResults(withoutResult),
		...(results ?? { rules: "The trader set no rules for this account." }),
		about: `Each check uses the rules that the trader had at that time. The risk check reads each trade alone, without the other open trades. ${RULES_DISCLAIMER}`,
		journalText: JOURNAL_TEXT,
	};
}
