import type { DateRange } from "./analytics";
import { roundCents } from "./currency";
import { groupBy } from "./group-by";
import {
	type ComplianceHistory,
	checkRules,
	type RuleCompliance,
	type RuleDay,
} from "./risk-rule-compliance";
import type { RiskRuleKind } from "./risk-rule-evaluation";
import { TradeStatus } from "./trade";

export type RuleInsights = RuleCompliance & {
	days: RuleDay[];
	/** Net P&L of the closed trades behind the violations of a rule, each trade once. */
	violatedPnl: Partial<Record<RiskRuleKind, number>>;
};

/** The same checks as evaluateCompliance, with the days and the result of the trades behind the violations. */
export function evaluateRuleInsights(
	history: ComplianceHistory,
	range: DateRange,
): RuleInsights {
	const tally = checkRules(history, range);
	const compliance = tally.result();
	const pnlOf = new Map(
		history.trades
			.filter(({ status }) => status === TradeStatus.Closed)
			.map((trade) => [trade.id, trade.netPnl ?? 0]),
	);
	const violatedPnl = Object.fromEntries(
		Array.from(
			groupBy(compliance.violations, ({ kind }) => kind),
			([kind, violations]) => {
				const ids = new Set(violations.flatMap((item) => item.sourceTradeIds));
				const total = [...ids].reduce(
					(sum, id) => sum + (pnlOf.get(id) ?? 0),
					0,
				);
				return [kind, roundCents(total)];
			},
		),
	);
	return { ...compliance, days: tally.days(), violatedPnl };
}
