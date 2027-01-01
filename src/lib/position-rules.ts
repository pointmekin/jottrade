import Decimal from "decimal.js";
import {
	ADD_GAP_TEXT,
	type AddCheck,
	AddGap,
	AddOutcome,
	deciding,
	entryChecks,
} from "./losing-add";
import {
	asOneBook,
	type OpenCount,
	openPositionCounts,
	type PositionTrade,
} from "./open-positions";
import type { RiskRules } from "./risk-rules";
import {
	compare,
	RiskRuleKind,
	RuleOutcome,
	type RuleResult,
	result,
} from "./rule-result";

/** The rules that compare a trade with the other open trades of its symbol and side. */
export const needsPositions = (rules: RiskRules) =>
	Boolean(rules.noLosingAdds || rules.maxOpenPositions);

const NO_SYMBOL = "Enter a symbol";
const NOT_OPEN = "The trade is not open yet";
const NO_POSITIONS = "Your open trades could not be read";

/** An average can have endless digits. One more than the prices keeps it apart from them. */
function shortAverage(average: number, prices: number[]) {
	const places = Math.max(...prices.map((price) => new Decimal(price).dp()));
	return new Decimal(average).toDecimalPlaces(places + 1).toNumber();
}

function losingAdd(check: AddCheck): RuleResult {
	const kind = RiskRuleKind.LosingAdd;
	if (check.outcome === AddOutcome.NotAdded)
		return result(kind, RuleOutcome.Pass);
	if (check.outcome === AddOutcome.Unknown)
		return result(kind, RuleOutcome.Unknown, {
			reason: ADD_GAP_TEXT[check.gap],
		});
	const { entry, earlier, average } = check;
	return result(kind, RuleOutcome.Violated, {
		actual: entry.price,
		limit: shortAverage(average, [entry.price, earlier.price]),
	});
}

function openPositions(limit: number, { known, possible }: OpenCount) {
	const kind = RiskRuleKind.OpenPositions;
	if (known <= limit && possible > limit)
		return result(kind, RuleOutcome.Unknown, {
			limit,
			actual: known,
			reason: ADD_GAP_TEXT[AddGap.EarlierExitTime],
		});
	return compare(kind, limit, known, known > limit);
}

/** Why a new trade cannot be checked, or null. */
function missingFact(
	open: PositionTrade[] | undefined,
	trade: PositionTrade | undefined,
) {
	if (!open || !trade) return NO_POSITIONS;
	return trade.symbol.trim() ? null : NO_SYMBOL;
}

/** Both rules for a new trade, against what was open at its entry. */
export function positionRules(
	{ noLosingAdds, maxOpenPositions }: RiskRules,
	open: PositionTrade[] | undefined,
	trade: PositionTrade | undefined,
): RuleResult[] {
	const reason = missingFact(open, trade);
	const book = open && trade ? asOneBook([...open, trade]) : [];
	const ofTrade = <Value>(checks: Map<number, Value>) =>
		trade && !reason ? checks.get(trade.id) : undefined;
	const add = noLosingAdds && ofTrade(entryChecks(book));
	const count = maxOpenPositions && ofTrade(openPositionCounts(book));
	const unchecked = (kind: RiskRuleKind, isSet: boolean) =>
		isSet
			? result(kind, RuleOutcome.Unknown, { reason: reason ?? NOT_OPEN })
			: result(kind, RuleOutcome.NotSet);
	const check = add && deciding(add)?.check;
	return [
		check
			? losingAdd(check)
			: unchecked(RiskRuleKind.LosingAdd, Boolean(noLosingAdds)),
		count && maxOpenPositions
			? openPositions(maxOpenPositions, count)
			: unchecked(RiskRuleKind.OpenPositions, Boolean(maxOpenPositions)),
	];
}

type PositionCheck<Version> = {
	tradeId: number;
	at: Date;
	version: Version;
	result: RuleResult;
};

/**
 * Both rules for each saved trade. The number of positions is read at the first
 * entry. Each entry of a position can be an add, with the rules of its own time.
 */
export function checkPositions<Version extends { rules: RiskRules }>(
	positions: PositionTrade[],
	versionAt: (at: Date) => Version | undefined,
): PositionCheck<Version>[] {
	const book = asOneBook(positions);
	const checks: PositionCheck<Version>[] = [];
	for (const [tradeId, entries] of entryChecks(book)) {
		const entry = deciding(
			entries.filter(({ at }) => versionAt(at)?.rules.noLosingAdds),
		);
		const version = entry && versionAt(entry.at);
		if (entry && version)
			checks.push({
				tradeId,
				at: entry.at,
				version,
				result: losingAdd(entry.check),
			});
	}
	for (const [tradeId, count] of openPositionCounts(book)) {
		const at = count.openedAt;
		const version = versionAt(at);
		const limit = version?.rules.maxOpenPositions;
		if (version && limit)
			checks.push({
				tradeId,
				at,
				version,
				result: openPositions(limit, count),
			});
	}
	return checks;
}
