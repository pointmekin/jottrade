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

export async function getPerformance(
	connection: AiConnection,
	question: ScopeQuestion,
) {
	const { userId } = connection;
	const { scope, facts } = await resolveQuestion(connection, question);
	const [{ stats }, insights, { withoutResult }] = await Promise.all([
		loadAnalytics(userId, scope),
		loadPerformanceInsights(userId, scope),
		countClosed(userId, scope),
	]);
	const { symbol, side } = question;
	return {
		...facts,
		filters: filterFacts({ symbol, side }),
		...tradeCount(insights.closedTrades),
		totals: {
			result: stats.totalPnL,
			wins: stats.winningTrades,
			losses: stats.losingTrades,
			breakeven: stats.breakevenTrades,
			winRatePercent: knownRounded(stats.winRate),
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
		journalText: JOURNAL_TEXT,
	};
}
