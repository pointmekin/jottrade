import { roundCents } from "./currency";
import {
	RiskRuleKind,
	RuleOutcome,
	type RuleResult,
} from "./risk-rule-evaluation";

/** One planned trade, checked against three rules, for the landing page. */
export const PLAN = {
	symbol: "XAUUSD",
	entry: 4446.2,
	stop: 4437.8,
	target: 4467.2,
	ouncesPerLot: 100,
	balance: 10_872.98,
};
export const LOTS = { min: 0.01, max: 0.3, step: 0.01 };
const LIMIT = { amount: 100, percent: 1.5, trades: 4 };
const TRADE_TODAY = 4;

const check = (
	kind: RuleResult["kind"],
	actual: number,
	limit: number,
): RuleResult => ({
	kind,
	actual,
	limit,
	outcome: actual > limit ? RuleOutcome.Violated : RuleOutcome.Pass,
	reason: null,
	until: null,
});

export function checkPlan(lots: number) {
	const risk = roundCents((PLAN.entry - PLAN.stop) * PLAN.ouncesPerLot * lots);
	const percent = (risk / PLAN.balance) * 100;
	return {
		risk,
		percent,
		reward: (PLAN.target - PLAN.entry) / (PLAN.entry - PLAN.stop),
		outcomes: [
			check(RiskRuleKind.TradeRiskAmount, risk, LIMIT.amount),
			check(RiskRuleKind.TradeRiskPercent, percent, LIMIT.percent),
			check(RiskRuleKind.DailyTradeCount, TRADE_TODAY, LIMIT.trades),
		],
	};
}
