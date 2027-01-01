import type { FormatMoney } from "./currency";
import type { RuleViolation } from "./risk-rule-compliance";
import { RiskRuleKind } from "./risk-rule-evaluation";
import { plural, RULE_LABEL } from "./risk-rule-format";
import { mistakeLabel, mistakesOf } from "./trade";

/** By the stored word in small letters. Imports and older versions use other words for the same mistake. */
const MISTAKE_PROMISE: Record<string, string> = {
	fomo: "Enter only at the planned price.",
	chased: "Enter only at the planned price.",
	"chased entry": "Enter only at the planned price.",
	"revenge trading": "Take a break after a loss before the next trade.",
	"oversize position": "Take the size from the stop, on every trade.",
	oversized: "Take the size from the stop, on every trade.",
	"early exit": "Let a winner reach its target.",
	"late exit": "Close when the plan says so.",
	"no trading plan": "Write the plan before the entry.",
	"moved stop loss": "Move a stop only toward profit.",
	"moved stop": "Move a stop only toward profit.",
	"averaged down": "Never add to a losing trade.",
};

function rulePromise({ kind, limit }: RuleViolation) {
	switch (kind) {
		case RiskRuleKind.RequiredStop:
			return "Set the stop before the entry, on every trade.";
		case RiskRuleKind.DailyTradeCount:
			return `Stop after ${plural(limit ?? 0, "trade")} a day.`;
		case RiskRuleKind.DailyLoss:
			return "Stop for the day at the daily loss limit.";
		case RiskRuleKind.Cooldown:
			return `Wait ${limit} minutes after losses in a row.`;
		case RiskRuleKind.TradeRiskAmount:
		case RiskRuleKind.TradeRiskPercent:
			return "Keep each trade inside the risk limit.";
		case RiskRuleKind.LosingAdd:
			return MISTAKE_PROMISE["averaged down"];
		case RiskRuleKind.OpenPositions:
			return `Hold at most ${plural(limit ?? 0, "position")} for one symbol and side.`;
	}
}

const timesText = (count: number) =>
	({ 1: "once", 2: "twice" })[count] ?? `${count} times`;

type MistakeTrade = { mistake?: string | null; result: number | null };

function topMistake(trades: MistakeTrade[]) {
	const found = new Map<string, { count: number; netPnl: number }>();
	const named = trades.flatMap((trade) =>
		mistakesOf(trade.mistake).map((mistake) => ({
			mistake,
			result: trade.result,
		})),
	);
	for (const { mistake, result } of named) {
		if (!(mistake.toLowerCase() in MISTAKE_PROMISE)) continue;
		const known = found.get(mistake) ?? { count: 0, netPnl: 0 };
		found.set(mistake, {
			count: known.count + 1,
			netPnl: known.netPnl + (result ?? 0),
		});
	}
	return [...found.entries()].sort(
		([, a], [, b]) => b.count - a.count || a.netPnl - b.netPnl,
	)[0];
}

/** One promise from what went wrong in the review: the most frequent mistake, else a broken rule. The trader has to choose it. */
export function suggestPromise(
	trades: MistakeTrade[],
	violations: RuleViolation[],
	{
		currency,
		unit,
		formatMoney,
	}: { currency: string; unit: "day" | "week"; formatMoney: FormatMoney },
) {
	const mistake = topMistake(trades);
	if (mistake) {
		const [name, { count, netPnl }] = mistake;
		const result = formatMoney(netPnl, currency, { signed: true });
		return {
			promise: MISTAKE_PROMISE[name.toLowerCase()],
			reason: `${mistakeLabel(name)} came up ${timesText(count)} that ${unit}, ${result}.`,
		};
	}
	const violation = violations.at(0);
	if (!violation) return null;
	return {
		promise: rulePromise(violation),
		reason: `That ${unit} broke your rule: ${RULE_LABEL[violation.kind].toLowerCase()}.`,
	};
}
