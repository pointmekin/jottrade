import {
	countClosed,
	groupFacts,
	JOURNAL_TEXT,
	known,
	missingResults,
	tradeCount,
} from "@/ai/answer";
import type { AiConnection } from "@/ai/connections";
import {
	filterFacts,
	resolveQuestion,
	type ScopeQuestion,
} from "@/ai/question";
import { loadHabitInsights } from "@/db/habit-insights";
import { type HabitRow, isFinding } from "@/lib/habit-finding";
import { INSIGHT_FOOTER } from "@/lib/insights";

const habitFacts = (rows: HabitRow[]) =>
	groupFacts(rows, (row) =>
		isFinding(row)
			? { standsOut: true, averageResultOfOtherTrades: row.othersAvg }
			: { standsOut: false },
	);

/** The habits of the Habits page, with the same test for what stands out. */
export async function getHabits(
	connection: AiConnection,
	question: ScopeQuestion,
) {
	const { userId } = connection;
	const { scope, facts } = await resolveQuestion(connection, question);
	const [insights, { withoutResult }] = await Promise.all([
		loadHabitInsights(userId, scope),
		countClosed(userId, scope),
	]);
	const { symbol, side } = question;
	return {
		...facts,
		filters: filterFacts({ symbol, side }),
		...tradeCount(insights.closedTrades),
		...missingResults(withoutResult),
		about: `A group stands out when it lost money and did clearly worse than the other trades, with 20 or more trades on each side. ${INSIGHT_FOOTER}`,
		tradesWithMistake: insights.withMistake,
		usualRiskPerTrade: known(insights.usualRisk),
		habits: {
			...habitFacts(insights.habits),
			about:
				'"Broke a rule" counts only trades with a rule check from their entry. An imported or synced trade has none. `get_rule_results` checks each trade.',
		},
		afterWinOrLoss: habitFacts(insights.sequence),
		orderInDay: habitFacts(insights.dayOrder),
		waitAfterLoss: habitFacts(insights.waits),
		addedToLosingTrade: {
			...habitFacts(insights.losingAdds.rows),
			tradesNotKnown: insights.losingAdds.notKnown,
		},
		journalText: JOURNAL_TEXT,
	};
}
