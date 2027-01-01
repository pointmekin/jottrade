import { realizedAt } from "./analytics";
import { roundCents } from "./currency";
import { resolveInstrumentSpec } from "./instruments";
import { ExecutionKind } from "./position";
import { type ReviewTradeSnapshot, reviewOutcome } from "./review";
import { TradeStatus } from "./trade";
import { TradeOutcome } from "./trade-outcome";
import { type DayClock, tradingDay, UTC_DAY } from "./trading-day";

type SnapshotLink = {
	includedInSnapshot: boolean;
	snapshot: ReviewTradeSnapshot;
};

/** What a trade brought in on each day of the review. */
function resultsByDay(trade: ReviewTradeSnapshot, clock: DayClock) {
	if (trade.fills)
		return trade.fills.flatMap((fill) =>
			fill.kind === ExecutionKind.Exit && fill.realizedPnl !== null
				? [
						{
							day: tradingDay(new Date(fill.executedAt), clock),
							amount: Number(fill.realizedPnl),
						},
					]
				: [],
		);
	if (trade.status !== TradeStatus.Closed || trade.netPnl === null) return [];
	return [{ day: closeDay(trade, clock), amount: Number(trade.netPnl) }];
}

const closeDay = (trade: ReviewTradeSnapshot, clock: DayClock) =>
	tradingDay(
		realizedAt({
			entryDate: new Date(trade.entryDate),
			exitDate: trade.exitDate ? new Date(trade.exitDate) : null,
		}),
		clock,
	);

/** The position closed in this review. A position that closed later does not count here. */
export const closedInReview = (trade: ReviewTradeSnapshot) =>
	trade.fills
		? trade.fills.some((fill) => fill.closesPosition)
		: trade.status === TradeStatus.Closed;

/** The result of a trade inside the review, or null when nothing closed in it. */
export function resultInReview(trade: ReviewTradeSnapshot) {
	const results = resultsByDay(trade, UTC_DAY);
	if (results.length === 0) return null;
	return roundCents(results.reduce((sum, { amount }) => sum + amount, 0));
}

/** How many closed trades with a known result won, lost or came out even. */
export function countInReview(trades: ReviewTradeSnapshot[]) {
	const outcomes = trades
		.filter((trade) => closedInReview(trade) && trade.netPnl !== null)
		.map(reviewOutcome);
	const countOf = (outcome: TradeOutcome) =>
		outcomes.filter((item) => item === outcome).length;
	return {
		won: countOf(TradeOutcome.Win),
		lost: countOf(TradeOutcome.Loss),
		breakeven: countOf(TradeOutcome.Breakeven),
	};
}

/** The days of a week with a result, the first day first. */
export function reviewDays(trades: ReviewTradeSnapshot[], clock: DayClock) {
	const days = new Map<string, { netPnl: number; trades: Set<number> }>();
	for (const trade of trades)
		for (const { day, amount } of resultsByDay(trade, clock)) {
			const known = days.get(day) ?? { netPnl: 0, trades: new Set<number>() };
			known.netPnl += amount;
			known.trades.add(trade.id);
			days.set(day, known);
		}
	return [...days.entries()]
		.map(([day, { netPnl, trades: ids }]) => ({
			day,
			netPnl: roundCents(netPnl),
			tradeCount: ids.size,
		}))
		.sort((a, b) => a.day.localeCompare(b.day));
}

/** "shares": the word after a size, as the trade had it in the review. */
export function unitOfReviewTrade({
	symbol,
	executionFacts,
}: ReviewTradeSnapshot) {
	const { risk, pnlContext } = executionFacts ?? {};
	const unit = risk?.quantityUnit ?? pnlContext?.quantityUnit;
	return String(
		unit ?? resolveInstrumentSpec(symbol).quantityUnit,
	).toLowerCase();
}

/** The trades that a completed review froze. */
export const frozenTrades = (links: readonly SnapshotLink[]) =>
	links.filter((link) => link.includedInSnapshot).map((link) => link.snapshot);

/** What differs now from the frozen trade, in sentences. Empty when nothing does. */
export function changesSince(
	frozen: ReviewTradeSnapshot,
	live: ReviewTradeSnapshot | undefined,
	money: (value: number) => string,
) {
	if (!live) return ["This trade is no longer in these days."];
	const changes: string[] = [];
	const result = resultInReview(live);
	if (result !== resultInReview(frozen))
		changes.push(
			result === null ? "It has no result now." : `Now ${money(result)}.`,
		);
	else if (live.executionFingerprint !== frozen.executionFingerprint)
		changes.push("Its prices or fills changed.");
	if ((live.notes ?? "") !== (frozen.notes ?? ""))
		changes.push("The note changed.");
	if (frozen.mistake !== undefined && live.mistake !== frozen.mistake)
		changes.push("The mistakes changed.");
	return changes;
}
