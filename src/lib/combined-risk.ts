import { roundCents } from "./currency";
import { type OpenRisk, openTradesOf, sumRisk } from "./open-risk";
import {
	RiskRuleKind,
	RuleOutcome,
	type RuleResult,
} from "./risk-rule-evaluation";
import type { TradeCaptureValues } from "./trade-capture";

/**
 * A rule as the entry form shows it. `together` adds the open trades of the
 * symbol. The stored check reads one trade alone, so `isStored` is false when
 * only the sum is over the limit.
 */
export type PreviewResult = RuleResult & {
	together?: { actual: number; openCount: number; isStored: boolean };
};

type CombinedInput = {
	values: TradeCaptureValues;
	/** The risk of the new trade, or null when it is unknown. */
	risk: number | null;
	/** Null when the open trades could not be read. */
	openTrades: OpenRisk[] | null;
};

const LIMITS_FOR_ONE_TRADE: RiskRuleKind[] = [
	RiskRuleKind.TradeRiskAmount,
	RiskRuleKind.TradeRiskPercent,
];

const isChecked = ({ kind, outcome }: RuleResult) =>
	LIMITS_FOR_ONE_TRADE.includes(kind) &&
	(outcome === RuleOutcome.Pass || outcome === RuleOutcome.Violated);

/** The two limits for one trade, read with the open trades of the same symbol. */
export function withOpenTrades(
	outcomes: RuleResult[],
	{ values, risk, openTrades }: CombinedInput,
): PreviewResult[] {
	const open = openTrades && openTradesOf(openTrades, values.symbol);
	if (open?.length === 0) return outcomes;
	const held = open && sumRisk(open);
	const total = held === null || risk === null ? null : held + risk;
	const reason = open
		? "The risk of your open trade in this symbol is unknown"
		: "Could not read your open trades";
	return outcomes.map((result) => {
		if (!isChecked(result)) return result;
		const isStored = result.outcome === RuleOutcome.Violated;
		if (!open || total === null)
			return isStored
				? result
				: { ...result, outcome: RuleOutcome.Unknown, reason };
		const actual = roundCents(
			result.kind === RiskRuleKind.TradeRiskPercent
				? (total / Number(values.balanceAccount)) * 100
				: total,
		);
		if (actual <= (result.limit ?? Infinity)) return result;
		// An open trade with its stop at breakeven adds nothing.
		if (actual === result.actual) return result;
		const together = { actual, openCount: open.length, isStored };
		return { ...result, outcome: RuleOutcome.Violated, together };
	});
}

/** True when the sum with an open trade is over a limit that this trade alone keeps. */
export const isOverOnlyTogether = (result: PreviewResult) =>
	result.together?.isStored === false;
