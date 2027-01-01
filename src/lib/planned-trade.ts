import type { z } from "zod";
import { type PreviewResult, withOpenTrades } from "./combined-risk";
import {
	type ContractValues,
	contractDefaults,
	contractPatch,
	isKnownSymbol,
	type SavedSymbol,
} from "./contract";
import { type FormatMoney, roundCents } from "./currency";
import { plannedRiskOf, planOf, stopSideError, unitOf } from "./log-trade";
import { type OpenRisk, openTradesOf, sumRisk } from "./open-risk";
import type { OverallFacts } from "./prop-limits";
import {
	evaluateEntry,
	type RuleContext,
	RuleOutcome,
} from "./risk-rule-evaluation";
import { hasRiskRules, RULES_DISCLAIMER } from "./risk-rules";
import { RULE_KEPT_TEXT, ruleSentenceOf } from "./rule-check-text";
import { ruleEntryOf } from "./rule-entry";
import { suggestSize } from "./suggested-size";
import { type TradeCaptureValues, tradeCaptureSchema } from "./trade-capture";
import { calculatePlannedRewardRisk } from "./trade-risk";
import { RiskUnavailableReason } from "./trade-risk-schema";

/** A trade that the trader thinks about. The entry is at the time of the check. */
export const plannedTradeSchema = tradeCaptureSchema.pick({
	symbol: true,
	side: true,
	entryPrice: true,
	quantity: true,
	initialStopPrice: true,
	targetPrice: true,
	entryQuoteToAccountRate: true,
	balanceAccount: true,
	market: true,
	sizeUnit: true,
	pointValue: true,
	confirmedUnitQuoteCurrency: true,
});
export type PlannedTrade = z.infer<typeof plannedTradeSchema>;

export type PlannedTradeFacts = {
	context: RuleContext;
	/** Every open trade of the account, not only those of the symbol. */
	openTrades: OpenRisk[];
	/** Null for an account without prop limits. */
	overall: OverallFacts | null;
	savedSymbols: SavedSymbol[];
};

/** A mistake in the plan itself, in words for the trader. */
export class PlannedTradeError extends Error {}

const NO_RULES = "No rules for this account.";

function rulesOf(
	lines: PreviewResult[],
	{ currency, version }: RuleContext,
	formatMoney: FormatMoney,
) {
	if (!version || !hasRiskRules(version.rules)) return null;
	return lines.map((line) => ({
		...line,
		status: RULE_KEPT_TEXT[line.outcome],
		sentence:
			line.outcome === RuleOutcome.NotSet
				? null
				: ruleSentenceOf(line, currency, version.timezone, formatMoney),
	}));
}

/** Pure, with the functions of "Log trade", so both give the same answer for the same facts. */
export function evaluatePlannedTrade(
	plan: PlannedTrade,
	{ context, openTrades, overall, savedSymbols }: PlannedTradeFacts,
	now: Date,
	formatMoney: FormatMoney,
) {
	const contract = contractDefaults(plan.symbol, savedSymbols);
	const values: TradeCaptureValues = {
		...plan,
		...contractPatch(plan, {}, contract),
		entryDate: now.toISOString(),
	};
	const stopError = stopSideError(values);
	if (stopError) throw new PlannedTradeError(stopError);

	const { currency } = context;
	const risk = plannedRiskOf(values, currency);
	const riskPlan = planOf(values, currency);
	const check = evaluateEntry(context, ruleEntryOf(values, currency));
	const rules = rulesOf(
		withOpenTrades(check.outcomes, { values, risk, openTrades }),
		context,
		formatMoney,
	);
	const inSymbol = openTradesOf(openTrades, values.symbol);
	const held = sumRisk(inSymbol);
	return {
		checkedAt: values.entryDate,
		currency,
		plan: {
			/** Null when the risk is unknown. `riskReason` then says why, also without rules. */
			risk: risk === null ? null : roundCents(risk),
			riskReason:
				risk === null
					? (riskPlan?.initialRiskSnapshot?.unavailableReason ??
						RiskUnavailableReason.InvalidInput)
					: null,
			riskPercent: riskPlan?.initialRiskPercent
				? roundCents(Number(riskPlan.initialRiskPercent))
				: null,
			rewardRisk: calculatePlannedRewardRisk(riskPlan?.initialRiskSnapshot),
		},
		/** Null when no rule is set. `noRules` then says so. */
		rules,
		noRules: rules ? null : NO_RULES,
		/** The open trades of the symbol, on both sides, and their risk with the plan. */
		together: {
			trades: inSymbol,
			risk: held === null || risk === null ? null : roundCents(held + risk),
		},
		/** Null when the account has no loss limit. */
		suggestedSize: suggestSize(values, context, openTrades, overall),
		unit: unitOf(values),
		/** The contract that the check used. Null when JotTrade knows the symbol. */
		contract: isKnownSymbol(values.symbol) ? null : (values as ContractValues),
		disclaimer: RULES_DISCLAIMER,
	};
}
