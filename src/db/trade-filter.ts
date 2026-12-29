import {
	and,
	asc,
	desc,
	eq,
	gte,
	inArray,
	isNull,
	like,
	lte,
	or,
	type SQL,
	type SQLWrapper,
	sql,
} from "drizzle-orm";
import { trades } from "@/db/schema";
import { habitCondition, sessionCondition } from "@/db/trade-habit";
import { tagCondition } from "@/db/trade-tags";
import {
	type AccountFilter,
	SymbolMatch,
	type TradeFilter,
} from "@/lib/analysis-scope";
import { PlanAdherence } from "@/lib/playbook-check";
import { RuleOutcome } from "@/lib/risk-rule-evaluation";
import { TradeStatus } from "@/lib/trade";
import {
	SortDirection,
	type TradeSort,
	TradeSortField,
} from "@/lib/trade-sort";
import { clockOf } from "@/lib/trading-day";
import { accountDay, zonedHour, zonedWeekday } from "./trading-day-sql";

/** The scope date of every screen: closed trades by exit, other trades by entry, as in `groupTradesByDay`. */
export const tradeScopeDate = sql`case when ${trades.status} = ${TradeStatus.Closed} then coalesce(${trades.exitDate}, ${trades.entryDate}) else ${trades.entryDate} end`;

/** Encodes like the timestamp columns, so the bound is UTC in any server timezone. */
export const scopeDateBound = (iso: string) =>
	sql.param(new Date(iso), trades.entryDate);

/** A check counts only for the strategy the trade has now; a check made for another strategy is stale. */
export const tradeAdherence = sql<PlanAdherence>`case when (${trades.playbookCheck}->>'strategyId')::int = ${trades.setupId} then ${trades.playbookCheck}->>'result' else ${PlanAdherence.Unchecked} end`;

const hasRuleOutcome = (outcome: RuleOutcome) =>
	sql`exists (select 1 from jsonb_array_elements(${trades.ruleCheck}->'outcomes') as item where item->>'outcome' = ${outcome})`;

/** The worst outcome of the entry check. A check that could not read the rules stores a reason and is unknown. A trade with no check, or with no rule set, is not checked. */
export const tradeRuleCheck = sql<RuleOutcome>`case when ${hasRuleOutcome(RuleOutcome.Violated)} then ${RuleOutcome.Violated} when ${hasRuleOutcome(RuleOutcome.Unknown)} or ${trades.ruleCheck}->>'reason' is not null then ${RuleOutcome.Unknown} when ${hasRuleOutcome(RuleOutcome.Pass)} then ${RuleOutcome.Pass} else ${RuleOutcome.NotSet} end`;

function setupCondition(setupId: TradeFilter["setupId"]) {
	if (setupId === "none") return isNull(trades.setupId);
	if (setupId === undefined) return undefined;
	return eq(trades.setupId, setupId);
}

/** Matches the text itself: a % or _ that a person types is not a wildcard. */
export const containsPattern = (text: string) =>
	`%${text.replaceAll(/[\\%_]/g, "\\$&")}%`;

function symbolCondition({ symbol, symbolMatch }: AccountFilter) {
	if (!symbol) return undefined;
	if (symbolMatch === SymbolMatch.Exact) return eq(trades.symbol, symbol);
	return like(trades.symbol, containsPattern(symbol));
}

/** A trade can have several mistakes. One of them is enough. */
function mistakeCondition(mistakes: AccountFilter["mistake"]) {
	if (!mistakes?.length) return undefined;
	const isChosen = inArray(sql`trim(one.word)`, mistakes);
	return sql`exists (select 1 from unnest(string_to_array(${trades.mistake}, ',')) as one(word) where ${isChosen})`;
}

/** Not in the bin. */
export const liveTrade = isNull(trades.deletedAt);

/** A leg is a broker row grouped into a position. Only by-id reads return it. A trade in the bin counts nowhere. */
export const positionRow = sql`(${isNull(trades.groupedIntoId)} and ${liveTrade})`;

const isOwned = (userId: string, id: number) =>
	and(eq(trades.id, id), eq(trades.userId, userId));

/** One trade of the user, for a read or a write by id. */
export const ownedTrade = (userId: string, id: number) =>
	and(liveTrade, isOwned(userId, id));

/** Also finds a trade in the bin. Only the bin itself needs it. */
export const ownedTradeOrDeleted = isOwned;

export function tradeConditions(userId: string, filter: AccountFilter) {
	return and(
		positionRow,
		eq(trades.userId, userId),
		eq(trades.portfolioId, filter.portfolioId),
		symbolCondition(filter),
		filter.side ? eq(trades.side, filter.side) : undefined,
		filter.status ? eq(trades.status, filter.status) : undefined,
		setupCondition(filter.setupId),
		filter.adherence ? eq(tradeAdherence, filter.adherence) : undefined,
		filter.ruleCheck ? eq(tradeRuleCheck, filter.ruleCheck) : undefined,
		filter.confidence?.length
			? inArray(trades.confidence, filter.confidence)
			: undefined,
		mistakeCondition(filter.mistake),
		tagCondition(filter.tagIds, filter.tagMatch),
		filter.weekday === undefined
			? undefined
			: eq(zonedWeekday(tradeScopeDate, clockOf(filter)), filter.weekday),
		filter.entryHour === undefined
			? undefined
			: eq(zonedHour(trades.entryDate, clockOf(filter)), filter.entryHour),
		sessionCondition(filter.session),
		habitCondition(userId, filter),
		filter.dateFrom
			? gte(tradeScopeDate, scopeDateBound(filter.dateFrom))
			: undefined,
		filter.dateTo
			? lte(tradeScopeDate, scopeDateBound(filter.dateTo))
			: undefined,
	);
}

/** Open and pending trades have no day yet. */
export const isUnclosed = inArray(trades.status, [
	TradeStatus.Open,
	TradeStatus.Pending,
]);

/**
 * The trades of the Trades list. An open or pending trade is in every period from its entry on,
 * so a new visit does not hide a position that is older than its first day. Results and
 * the period strip use `tradeConditions`, where each trade has one day.
 */
export const listConditions = (
	userId: string,
	{ dateFrom, ...filter }: AccountFilter,
) =>
	and(
		tradeConditions(userId, filter),
		dateFrom
			? or(isUnclosed, gte(tradeScopeDate, scopeDateBound(dateFrom)))
			: undefined,
	);

/** Without an account there is no trade. An empty `or` would be every trade. */
export const inAnyAccount = <T>(
	accounts: T[],
	conditionOf: (account: T) => SQL | undefined,
): SQL => or(...accounts.map(conditionOf)) ?? sql`false`;

/** The Trades list of several accounts, each with its own day and bounds. */
export const listOf = (userId: string, accounts: AccountFilter[]) =>
	inAnyAccount(accounts, (account) => listConditions(userId, account));

const listGroup = sql`case ${trades.status} when ${TradeStatus.Open} then 0 when ${TradeStatus.Pending} then 1 else 2 end`;

const SORT_COLUMN = {
	[TradeSortField.Day]: tradeScopeDate,
	[TradeSortField.EntryDate]: trades.entryDate,
	[TradeSortField.ScopeDate]: tradeScopeDate,
	[TradeSortField.Symbol]: trades.symbol,
	[TradeSortField.NetPnl]: trades.netPnl,
	[TradeSortField.ReturnPercent]: trades.returnPercent,
} satisfies Record<TradeSortField, SQLWrapper>;

/**
 * The id breaks ties, so a page boundary never repeats or skips a row. The days
 * of several accounts can end at different moments, so the day comes before the
 * time. Else a day could have two headings.
 */
export function tradeOrder(
	{ sort, dir }: TradeSort,
	accounts: AccountFilter[] = [],
) {
	const isDay = sort === TradeSortField.Day;
	const groups = isDay ? [asc(listGroup)] : [];
	const days =
		isDay && accounts.length > 1 ? [accountDay(tradeScopeDate, accounts)] : [];
	if (dir === SortDirection.Asc)
		return [
			...groups,
			...days.map((day) => asc(day)),
			sql`${SORT_COLUMN[sort]} asc nulls last`,
			asc(trades.id),
		];
	return [
		...groups,
		...days.map((day) => desc(day)),
		sql`${SORT_COLUMN[sort]} desc nulls last`,
		desc(trades.id),
	];
}
