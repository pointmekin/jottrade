import {
	accountFacts,
	chooseAccount,
	clockOfAccount,
	countClosed,
	dayFacts,
	JOURNAL_TEXT,
	known,
	ToolProblem,
	tradeCount,
} from "@/ai/answer";
import type { AiConnection } from "@/ai/connections";
import { loadAnalytics, loadPerformanceInsights } from "@/db/performance";
import { analysisScopeSchema } from "@/lib/analysis-scope";
import type { InsightGroup } from "@/lib/insight-groups";
import { FEW_TRADES, isFew } from "@/lib/insight-text";
import { toScopeQuery } from "@/lib/journal-search";
import { DEFAULT_PERIOD, describePeriod, PeriodPreset } from "@/lib/period";
import { TRADE_SIDE_LABEL, type TradeSide } from "@/lib/trade";
import type { DayClock } from "@/lib/trading-day";

/** A trader can have hundreds of symbols. The groups come with the largest result first. */
const MOST_GROUPS = 30;

export type PerformanceQuestion = {
	account?: number;
	period?: Exclude<PeriodPreset, typeof PeriodPreset.Custom>;
	from?: string;
	to?: string;
	symbol?: string;
	side?: TradeSide;
};

const rounded = (value: number | null) =>
	known(value === null ? null : Math.round(value * 100) / 100);

function groupFacts(groups: InsightGroup[]) {
	const left = groups.length - MOST_GROUPS;
	return {
		groups: groups.slice(0, MOST_GROUPS).map((group) => ({
			name: group.name,
			closedTrades: group.count,
			...(isFew(group.count) && { fewTrades: FEW_TRADES }),
			result: group.totalPnl,
			averageResult: group.avgPnl,
			winRatePercent: rounded(group.winRate),
			averageR: rounded(group.avgR),
		})),
		...(left > 0 && { groupsNotShown: left }),
	};
}

function selectionOf({ period, from, to }: PerformanceQuestion) {
	if (!from && !to)
		return { preset: period ?? DEFAULT_PERIOD, from: undefined, to: undefined };
	if (period)
		throw new ToolProblem("Give a `period`, or `from` and `to`, not both.");
	if (from && to && from > to)
		throw new ToolProblem("`from` must not be after `to`.");
	return { preset: PeriodPreset.Custom, from, to };
}

function scopeOf(
	portfolioId: number,
	{ symbol, side }: PerformanceQuestion,
	selection: ReturnType<typeof selectionOf>,
	clock: DayClock,
) {
	return analysisScopeSchema.parse({
		...toScopeQuery(
			{
				period: selection.preset,
				dateFrom: selection.from,
				dateTo: selection.to,
				symbol,
				side,
			},
			clock,
		),
		portfolioId,
	});
}

export async function getPerformance(
	connection: AiConnection,
	question: PerformanceQuestion,
) {
	const { userId } = connection;
	const account = await chooseAccount(connection, question.account);
	const clock = clockOfAccount(account, connection);
	const selection = selectionOf(question);
	const scope = scopeOf(account.id, question, selection, clock);
	const [{ stats }, insights, { withoutResult }] = await Promise.all([
		loadAnalytics(userId, scope),
		loadPerformanceInsights(userId, scope),
		countClosed(userId, { ...scope, portfolioId: account.id }),
	]);
	const { symbol, side } = question;
	return {
		...accountFacts(account),
		period: {
			name: describePeriod(selection, clock),
			from: scope.dateFrom ?? "The first trade",
			to: scope.dateTo ?? "Now",
			...dayFacts(clock),
		},
		filters:
			symbol || side
				? {
						...(symbol && { symbolContains: symbol }),
						...(side && { side: TRADE_SIDE_LABEL[side] }),
					}
				: "None",
		...tradeCount(insights.closedTrades),
		totals: {
			result: stats.totalPnL,
			wins: stats.winningTrades,
			losses: stats.losingTrades,
			breakeven: stats.breakevenTrades,
			winRatePercent: rounded(stats.winRate),
			profitFactor: rounded(stats.profitFactor),
			closedTradesWithR: insights.withR,
			longestWinStreak: insights.streaks.wins,
			longestLossStreak: insights.streaks.losses,
			averageHoursHeldByWinners: rounded(insights.held.winners.hours),
			averageHoursHeldByLosers: rounded(insights.held.losers.hours),
			...(withoutResult > 0 && {
				closedTradesWithoutResult: `${withoutResult}. Their result is "Not known". The totals count them as zero.`,
			}),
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
