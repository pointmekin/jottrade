import {
	countClosed,
	groupFacts,
	JOURNAL_TEXT,
	knownRounded,
	missingResults,
	tradeCount,
} from "@/ai/answer";
import type { AiConnection } from "@/ai/connections";
import {
	filterFacts,
	resolveQuestion,
	type ScopeQuestion,
} from "@/ai/question";
import { loadAnalytics, loadPerformanceInsights } from "@/db/performance";
import { formatMoney, roundCents } from "@/lib/currency";
import type { InsightGroup } from "@/lib/insight-groups";
import { breakevenNote } from "@/lib/trade-outcome";
import { OTHER_SESSION, sessionsText } from "@/lib/trading-session";

/** The trade list and the groups have only closed trades, so without this the model sees two results. */
function otherResults(total: number, closedGroups: InsightGroup[]) {
	const ofClosedTrades = roundCents(
		closedGroups.reduce((sum, { totalPnl }) => sum + totalPnl, 0),
	);
	const other = roundCents(total - ofClosedTrades);
	return (
		other !== 0 && {
			resultOfClosedTrades: ofClosedTrades,
			otherResults: {
				amount: other,
				about:
					"Part of the result, but not of a closed trade: account adjustments, such as fees, swaps and dividends, and partial exits of open trades. The groups and the trade list leave it out.",
			},
		}
	);
}

export async function getPerformance(
	connection: AiConnection,
	question: ScopeQuestion,
) {
	const { userId } = connection;
	const { account, scope, facts } = await resolveQuestion(connection, question);
	const [{ stats }, insights, { withoutResult }] = await Promise.all([
		loadAnalytics(userId, scope),
		loadPerformanceInsights(userId, scope),
		countClosed(userId, scope),
	]);
	const { symbol, side } = question;
	const breakeven = breakevenNote([account], formatMoney);
	return {
		...facts,
		filters: filterFacts({ symbol, side }),
		...(breakeven && { breakevenRule: breakeven }),
		...tradeCount(insights.closedTrades),
		totals: {
			result: stats.totalPnL,
			...otherResults(stats.totalPnL, insights.bySide),
			wins: stats.winningTrades,
			losses: stats.losingTrades,
			breakeven: stats.breakevenTrades,
			winRatePercent: knownRounded(stats.winRate),
			neededWinRatePercent: knownRounded(stats.neededWinRate),
			profitFactor: knownRounded(stats.profitFactor),
			closedTradesWithR: insights.withR,
			longestWinStreak: insights.streaks.wins,
			longestLossStreak: insights.streaks.losses,
			averageHoursHeldByWinners: knownRounded(insights.held.winners.hours),
			averageHoursHeldByLosers: knownRounded(insights.held.losers.hours),
			...missingResults(withoutResult),
		},
		accountBalance: {
			atStart: stats.openingBalance,
			atEnd: stats.totalBalance,
			depositsMinusWithdrawals: stats.netDeposits,
		},
		byStrategy: groupFacts(insights.byStrategy),
		bySymbol: groupFacts(insights.bySymbol),
		bySide: groupFacts(insights.bySide),
		byWeekday: groupFacts(insights.byWeekday),
		bySession: groupFacts(insights.bySession),
		sessionTimes: `By the time of entry: ${sessionsText(insights.sessions)}. All other times are in ${OTHER_SESSION.name}.`,
		journalText: JOURNAL_TEXT,
	};
}
