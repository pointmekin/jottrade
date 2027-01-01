import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { requireOwnedPortfolio } from "@/db/portfolios";
import { loadRuleHistory } from "@/db/risk-rule-compliance";
import { trades } from "@/db/schema";
import { liveTrade } from "@/db/trade-filter";
import { cashRealizations } from "@/lib/analytics";
import { type ChallengeForm, toChallengeRules } from "@/lib/challenge-form";
import {
	type ChallengeExit,
	challengeDays,
	type DayWalk,
	isFewDays,
	testChallenge,
	walkStart,
} from "@/lib/challenge-test";
import type { ComplianceHistory } from "@/lib/risk-rule-compliance";
import { TradeStatus } from "@/lib/trade";
import { accountClock } from "@/lib/trading-day";

type Exit = ChallengeExit & { id: string; tradeId: number };

/** The same results as the room on Home, and a null for a closed trade that has none. */
const exitsOf = (trade: ComplianceHistory["trades"][number]): Exit[] =>
	cashRealizations({ ...trade, netPnl: trade.netPnl ?? 0 }).map(
		({ at, amount }, index) => ({
			id: `${trade.id}-${index}`,
			at,
			amount:
				trade.status === TradeStatus.Closed &&
				trade.netPnl === null &&
				!trade.realizations
					? null
					: amount,
			tradeId: trade.id,
		}),
	);

type Account = { portfolioId: number; timeZone: string };

/** `timeZone` decides the day of an account without a time zone. */
async function loadDays(
	userId: string,
	{ portfolioId, timeZone }: Account,
	{ from, to }: ChallengeForm,
) {
	const [account, history] = await Promise.all([
		requireOwnedPortfolio(userId, portfolioId),
		loadRuleHistory(userId, portfolioId),
	]);
	const clock = accountClock({
		timezone: account.reviewTimezone ?? timeZone,
		dayEndsAt: account.dayEndsAt,
	});
	const days = challengeDays(
		history.trades.flatMap(exitsOf),
		{ clock, now: new Date() },
		{ from, to },
	);
	return { clock, days };
}

/** One start on each past trading day of the account. It only reads. */
export async function loadChallenge(
	userId: string,
	account: Account,
	form: ChallengeForm,
) {
	const { clock, days } = await loadDays(userId, account, form);
	return {
		clock,
		dayCount: days.length,
		firstDay: days[0]?.day ?? null,
		lastDay: days.at(-1)?.day ?? null,
		// Null, so that no reader can count the starts of a few days.
		starts: isFewDays(days.length)
			? null
			: testChallenge(days, toChallengeRules(form)),
	};
}

const namesOf = async (userId: string, ids: number[]) =>
	new Map(
		ids.length
			? (
					await db
						.select({
							id: trades.id,
							symbol: trades.symbol,
							side: trades.side,
						})
						.from(trades)
						.where(
							and(
								liveTrade,
								eq(trades.userId, userId),
								inArray(trades.id, ids),
							),
						)
				).map(({ id, ...name }) => [id, name])
			: [],
	);

/** The days of one start, each with the trades that count. Null when no start is on this day. */
export async function loadChallengeStart(
	userId: string,
	account: Account,
	form: ChallengeForm,
	startDay: string,
) {
	const { clock, days } = await loadDays(userId, account, form);
	const index = days.findIndex(({ day }) => day === startDay);
	if (index < 0 || isFewDays(days.length)) return null;
	const rules = toChallengeRules(form);
	const walked: (DayWalk & { day: string; lowest: number; exits: Exit[] })[] =
		[];
	const start = walkStart(days, index, rules, (walk, lowest, at) => {
		const { day, exits } = days[at];
		walked.push({
			...walk,
			day,
			lowest,
			// The start is over at the exit that ended it, so the later ones are not a part of it.
			exits: exits.filter((exit) => !walk.endedAt || exit.at <= walk.endedAt),
		});
	});
	const names = await namesOf(userId, [
		...new Set(walked.flatMap(({ exits }) => exits.map((e) => e.tradeId))),
	]);
	return {
		...start,
		clock,
		days: walked.map(({ total, exits, ...day }) => ({
			...day,
			balance: rules.startingBalance + total,
			exits: exits.flatMap((exit) => {
				const name = names.get(exit.tradeId);
				return name ? [{ ...exit, ...name }] : [];
			}),
		})),
	};
}
