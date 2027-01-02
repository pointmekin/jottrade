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
import { accountClock, type DayClock } from "./trading-day";

export type HomeToday = {
	dayKey: string;
	timezone: string;
	dayEndsAt: number;
	/** The `count` exits of today. `missingCount` trades closed today without a result. */
	closed: { result: number; missingCount: number; count: number };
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

/** Today for Home. It uses the day of the rules, or `clock` for an account without rules. */
export function evaluateHomeToday(
	history: ComplianceHistory,
	prices: OpenPositionPrice[],
	{ clock, now, limits }: { clock: DayClock; now: Date; limits: PropLimits },
): HomeToday {
	const rules = evaluateToday(history, now);
	const day = rules ? accountClock(rules) : clock;
	// The day facts need a version for the end of the day only, so an account without rules gets one that has none.
	const context = buildRuleContext(
		{
			...history,
			versions: [
				{
					version: 0,
					rules: { v: 1 },
					timezone: day.timeZone,
					dayEndsAt: day.dayEndsAt,
					effectiveFrom: new Date(0),
				},
			],
		},
		now,
	);
	return {
		dayKey: context.dayKey ?? "",
		timezone: day.timeZone,
		dayEndsAt: day.dayEndsAt,
		closed: {
			result: context.realizedPnl,
			missingCount: context.missingPnlCount,
			count: context.exitCount ?? 0,
		},
		open: openResult(prices),
		rules,
		savedRules: versionInEffect(history.versions, now)?.rules ?? null,
		overall: overallFacts(limits, history.trades, { clock, now }),
	};
}
