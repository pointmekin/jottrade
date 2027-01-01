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
import { formatMoney } from "@/lib/currency";
import { breakevenNote } from "@/lib/trade-outcome";
import { OTHER_SESSION, sessionsText } from "@/lib/trading-session";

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
