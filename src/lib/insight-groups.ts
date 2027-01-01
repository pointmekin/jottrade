import { type OutcomeRecord, realizedAt } from "./analytics";
import { groupBy } from "./group-by";
import {
	type GroupSummary,
	splitByOutcome,
	summarizeGroup,
} from "./group-summary";
import { SESSION_WINDOWS, sessionOf, type TradingSession } from "./insights";
import type { TradeSide } from "./trade";
import { type Counted, TradeOutcome } from "./trade-outcome";
import { tradingWeekday, type WithClock } from "./trading-day";

/** `r` is the realized R, or null without an original risk in the account currency. */
export type InsightTrade = OutcomeRecord & { id: number; r: number | null };

export type InsightGroup = GroupSummary & {
	key: string;
	name: string;
	/** The mean of the trades that have an R. Null when none has one. */
	avgR: number | null;
};

export function averageR(trades: { r: number | null }[]): number | null {
	const values = trades.flatMap(({ r }) => (r === null ? [] : [r]));
	if (values.length === 0) return null;
	return values.reduce((a, b) => a + b, 0) / values.length;
}

export function summarizeInsight(
	key: string,
	name: string,
	trades: (Counted & { r: number | null })[],
): InsightGroup {
	return {
		key,
		name,
		...summarizeGroup(trades),
		avgR: averageR(trades),
	};
}

/** Each trade is in one group. The groups come in the order of their first trade. */
export function insightGroups<T extends InsightTrade>(
	trades: T[],
	keyOf: (trade: T) => string,
	nameOf: (key: string) => string,
): InsightGroup[] {
	return Array.from(groupBy(trades, keyOf), ([key, group]) =>
		summarizeInsight(key, nameOf(key), group),
	);
}

export const byResult = (a: InsightGroup, b: InsightGroup) =>
	b.totalPnl - a.totalPnl || b.count - a.count;

export type HeatCell = {
	session: TradingSession;
	/** 0 is Sunday, by the close, as the weekday filter. */
	weekday: number;
	count: number;
	avgR: number | null;
};

/** Only the cells with trades. The session comes from the entry, the weekday from the close. */
export function sessionWeekdayCells(
	trades: (InsightTrade & WithClock)[],
): HeatCell[] {
	const weekdays = groupBy(trades, (trade) =>
		tradingWeekday(realizedAt(trade), trade.clock),
	);
	return Array.from(weekdays).flatMap(([weekday, onDay]) =>
		SESSION_WINDOWS.flatMap(({ session }) => {
			const cell = onDay.filter(
				(trade) => sessionOf(trade.entryDate) === session,
			);
			if (cell.length === 0) return [];
			return [{ session, weekday, count: cell.length, avgR: averageR(cell) }];
		}),
	);
}

const SPREAD_STEP = 0.5;
const SPREAD_FROM = -2;
const SPREAD_TO = 4;

export type SpreadBar = { r: number; count: number };

/** Counts by R, to the nearest 0.5R. The first and the last bar also hold everything beyond them. */
export function spreadOfR(trades: { r: number | null }[]): SpreadBar[] {
	const bars = Array.from(
		{ length: (SPREAD_TO - SPREAD_FROM) / SPREAD_STEP + 1 },
		(_, index) => ({ r: SPREAD_FROM + index * SPREAD_STEP, count: 0 }),
	);
	for (const { r } of trades) {
		if (r === null) continue;
		const nearest = Math.round(r / SPREAD_STEP) * SPREAD_STEP;
		const shown = Math.min(SPREAD_TO, Math.max(SPREAD_FROM, nearest));
		bars[(shown - SPREAD_FROM) / SPREAD_STEP].count += 1;
	}
	return bars;
}

/** The longest runs in the order of the close. A breakeven trade ends a run. */
export function longestStreaks(trades: InsightTrade[]) {
	const inOrder = [...trades].sort(
		(a, b) => realizedAt(a).getTime() - realizedAt(b).getTime() || a.id - b.id,
	);
	const longest = { wins: 0, losses: 0 };
	let wins = 0;
	let losses = 0;
	for (const { outcome } of inOrder) {
		wins = outcome === TradeOutcome.Win ? wins + 1 : 0;
		losses = outcome === TradeOutcome.Loss ? losses + 1 : 0;
		longest.wins = Math.max(longest.wins, wins);
		longest.losses = Math.max(longest.losses, losses);
	}
	return longest;
}

/** The trades with the best results, best first. A losing trade is never one of them. */
export const bestTrades = <T extends InsightTrade>(trades: T[], size: number) =>
	splitByOutcome(trades)
		.wins.sort((a, b) => b.netPnl - a.netPnl || a.id - b.id)
		.slice(0, size);

export const worstTrades = <T extends InsightTrade>(
	trades: T[],
	size: number,
) =>
	splitByOutcome(trades)
		.losses.sort((a, b) => a.netPnl - b.netPnl || a.id - b.id)
		.slice(0, size);

export type ListedTrade = {
	id: number;
	portfolioId: number;
	symbol: string;
	side: TradeSide;
	closedAt: Date;
	netPnl: number;
	r: number | null;
	notes: string | null;
};

export const toListedTrade = (
	trade: InsightTrade &
		Pick<ListedTrade, "portfolioId" | "symbol" | "side" | "notes">,
): ListedTrade => ({
	id: trade.id,
	portfolioId: trade.portfolioId,
	symbol: trade.symbol,
	side: trade.side,
	closedAt: realizedAt(trade),
	netPnl: trade.netPnl,
	r: trade.r,
	notes: trade.notes,
});

export const latestTrades = <T extends InsightTrade>(
	trades: T[],
	size: number,
) =>
	[...trades]
		.sort(
			(a, b) =>
				realizedAt(b).getTime() - realizedAt(a).getTime() || b.id - a.id,
		)
		.slice(0, size);
