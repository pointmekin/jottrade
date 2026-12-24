import { roundCents } from "./currency";
import type { OpenPositionPrice } from "./open-position";
import {
	type OverallFacts,
	overallFacts,
	type PropLimits,
} from "./prop-limits";
import type { ComplianceHistory } from "./risk-rule-compliance";
import { buildRuleContext, versionInEffect } from "./risk-rule-evaluation";
import type { RiskRules } from "./risk-rules";
import { evaluateToday, type RuleToday } from "./rule-today";

export type HomeToday = {
	dayKey: string;
	timezone: string;
	/** The exits of today. `missingCount` trades closed today without a result. */
	closed: { result: number; missingCount: number };
	/** Every open trade at its last price. `pricedCount` of them have a result. */
	open: {
		result: number;
		count: number;
		pricedCount: number;
		/** The time of the oldest price that `result` uses. */
		readAt: string | null;
	};
	/** Null when no rule is set. */
	rules: RuleToday | null;
	savedRules: RiskRules | null;
	/** Null for an account without prop limits. */
	overall: OverallFacts | null;
};

function openResult(prices: OpenPositionPrice[]) {
	const priced = prices.filter((item) => item.floatingResult !== null);
	return {
		result: roundCents(
			priced.reduce((total, item) => total + Number(item.floatingResult), 0),
		),
		count: prices.length,
		pricedCount: priced.length,
		readAt:
			priced
				.flatMap(({ readAt }) => readAt ?? [])
				.sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null,
	};
}

/** Today for Home. It uses the day of the rules, or `timezone` for an account without rules. */
export function evaluateHomeToday(
	history: ComplianceHistory,
	prices: OpenPositionPrice[],
	{
		timezone,
		now,
		limits,
	}: { timezone: string; now: Date; limits: PropLimits },
): HomeToday {
	const rules = evaluateToday(history, now);
	const day = rules?.timezone ?? timezone;
	// The day facts need a version for the timezone only, so an account without rules gets one that has none.
	const context = buildRuleContext(
		{
			...history,
			versions: [
				{
					version: 0,
					rules: { v: 1 },
					timezone: day,
					effectiveFrom: new Date(0),
				},
			],
		},
		now,
	);
	return {
		dayKey: context.dayKey ?? "",
		timezone: day,
		closed: {
			result: context.realizedPnl,
			missingCount: context.missingPnlCount,
		},
		open: openResult(prices),
		rules,
		savedRules: versionInEffect(history.versions, now)?.rules ?? null,
		overall: overallFacts(limits, history.trades, now),
	};
}
