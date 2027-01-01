import {
	accountFacts,
	chooseAccount,
	countClosed,
	dayFacts,
	JOURNAL_TEXT,
	known,
	NOT_KNOWN,
	tradeCount,
} from "@/ai/answer";
import type { AiConnection } from "@/ai/connections";
import { loadToday } from "@/db/today";
import { roundCents } from "@/lib/currency";
import { todayResult } from "@/lib/group-today";
import type { HomeToday } from "@/lib/home-today";
import {
	lowestBalance,
	type OverallFacts,
	overallRoom,
	TRAILING_NOTE,
} from "@/lib/prop-limits";
import { RuleOutcome, type RuleResult } from "@/lib/risk-rule-evaluation";
import { RULES_DISCLAIMER } from "@/lib/risk-rules";
import { leftOutText, warningsOf } from "@/lib/today-text";
import { accountClock, boundEnd, boundStart } from "@/lib/trading-day";

const NO_LIMIT = "The trader set no such limit.";
const REACHED = "Reached. Nothing is left.";

function dailyLossFacts(result: RuleResult | null | undefined) {
	if (!result) return NO_LIMIT;
	const { limit, actual, outcome, reason } = result;
	if (outcome === RuleOutcome.Violated) return { limit, left: REACHED };
	if (outcome === RuleOutcome.Unknown || limit === null)
		return { limit: known(limit), left: NOT_KNOWN, reason };
	return { limit, left: roundCents(limit - (actual ?? 0)) };
}

/** Nothing for a fixed limit. */
function movingLimitFacts(overall: OverallFacts) {
	if (!overall.trail) return {};
	const lowest = lowestBalance(overall);
	return {
		movesUp: "At the end of each day, with the best day end",
		lowestBalanceAllowed: known(lowest?.balance ?? null),
		...(lowest?.day && { fromDayEnd: lowest.day }),
		note: TRAILING_NOTE,
	};
}

function overallFacts({ overall }: HomeToday) {
	if (!overall) return NO_LIMIT;
	const room = overallRoom(overall);
	const facts = {
		limit: known(overall.lossLimit),
		...movingLimitFacts(overall),
	};
	if (room.kind === "room") return { ...facts, left: room.room };
	if (room.kind === "reached") return { ...facts, left: REACHED };
	return { ...facts, left: NOT_KNOWN, reason: room.text };
}

function tradeLimitFacts({ rules }: HomeToday) {
	if (!rules?.trades) return NO_LIMIT;
	const { limit, entered } = rules.trades;
	return { limit, opened: entered, left: Math.max(0, limit - entered) };
}

function waitFacts({ rules }: HomeToday, now: number) {
	const wait = rules?.cooldown;
	if (!wait) return "The trader set no wait after losses.";
	if (wait.reason) return { until: NOT_KNOWN, reason: wait.reason };
	if (!wait.until || Date.parse(wait.until) <= now) return "No wait now.";
	return { until: wait.until };
}

function openFacts({ open }: HomeToday) {
	return {
		trades: open.count,
		result: open.count > 0 && open.pricedCount === 0 ? NOT_KNOWN : open.result,
		withoutPrice: open.count - open.pricedCount,
		oldestPriceAt: open.count > 0 ? known(open.readAt) : null,
	};
}

export async function getToday(
	connection: AiConnection,
	{ account: accountId }: { account?: number },
) {
	const { userId, timeZone } = connection;
	const account = await chooseAccount(connection, accountId);
	const today = await loadToday(userId, account.id, timeZone);
	const clock = accountClock(today);
	const { closed } = await countClosed(userId, {
		portfolioId: account.id,
		dateFrom: boundStart(today.dayKey, clock),
		dateTo: boundEnd(today.dayKey, clock),
	});
	const now = Date.now();
	return {
		...accountFacts(account),
		period: { name: "Today", day: today.dayKey, ...dayFacts(clock) },
		filters: "None",
		...tradeCount(closed),
		result: {
			total: todayResult(today),
			closed: today.closed.result,
			closedWithoutResult: today.closed.missingCount,
			open: openFacts(today),
			leftOut: leftOutText(today),
		},
		limits: {
			warnings: warningsOf(today, now),
			dailyLoss: dailyLossFacts(today.rules?.dailyLoss),
			overallLoss: overallFacts(today),
			tradesToday: tradeLimitFacts(today),
			waitAfterLosses: waitFacts(today, now),
			about: `What is left counts closed trades only. ${RULES_DISCLAIMER}`,
		},
		journalText: JOURNAL_TEXT,
	};
}
