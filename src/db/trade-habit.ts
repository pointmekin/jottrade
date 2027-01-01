import { and, or, type SQL, sql } from "drizzle-orm";
import { trades } from "@/db/schema";
import { tradeOutcome } from "@/db/trade-outcome-sql";
import { zonedDay, zonedTime } from "@/db/trading-day-sql";
import type { AccountFilter } from "@/lib/analysis-scope";
import { DAY_ORDER_GROUPS, HabitGroup, WAIT_WINDOWS } from "@/lib/insights";
import { TradeStatus } from "@/lib/trade";
import { TradeOutcome } from "@/lib/trade-outcome";
import { clockOf } from "@/lib/trading-day";
import { OTHER_SESSION, type SessionWindow } from "@/lib/trading-session";

function isInWindow({ startsAt, endsAt, timeZone }: SessionWindow) {
	const time = zonedTime(trades.entryDate, timeZone);
	const isAfterStart = sql`${time} >= ${startsAt}::time`;
	const isBeforeEnd = sql`${time} < ${endsAt}::time`;
	return startsAt < endsAt
		? sql`(${isAfterStart} and ${isBeforeEnd})`
		: sql`(${isAfterStart} or ${isBeforeEnd})`;
}

/** The same rule as `sessionOf` in src/lib/trading-session.ts. A session that the trader removed has no trades. */
export function sessionCondition({
	session,
	sessions,
}: Pick<AccountFilter, "session" | "sessions">): SQL | undefined {
	if (session === undefined) return undefined;
	if (!sessions) throw new Error("Resolve the accounts before this filter.");
	const isOther = session === OTHER_SESSION.key;
	const index = sessions.findIndex(({ key }) => key === session);
	if (index < 0 && !isOther) return sql`false`;
	const earlier = or(
		...sessions.slice(0, isOther ? undefined : index).map(isInWindow),
	);
	return and(
		isOther ? undefined : isInWindow(sessions[index]),
		earlier && sql`not ${earlier}`,
	);
}

const exitTime = sql`coalesce(exit_date, entry_date)`;

/**
 * The same groups as `sequenceGroups`, `dayOrderGroups` and `waitGroups` in
 * src/lib/insights.ts. They read the whole account, not only the filtered
 * trades. `habit-filter.integration.test.ts` compares both.
 */
export function habitCondition(
	userId: string,
	{ habits, losingAddIds, ...filter }: AccountFilter,
): SQL | undefined {
	return and(
		...(habits ?? []).map((habit) =>
			habit === HabitGroup.AddedToLosing
				? isLosingAdd(losingAddIds)
				: isInGroup(userId, habit, filter),
		),
	);
}

/** An average entry needs each fill in order, so `losingAdds` finds these trades and `resolveEach` brings their ids. */
function isLosingAdd(ids: number[] | undefined): SQL {
	if (!ids) throw new Error("Resolve the accounts before this filter.");
	const list = `{${ids.join(",")}}`;
	return sql`${trades.id} = any(${list}::int[])`;
}

/**
 * `is true` keeps PostgreSQL from a join with the ids. It expects one row from
 * that join, and then compares each trade of the list with each partial exit.
 */
const isIn = (ids: SQL) => sql`(${trades.id} in (${ids})) is true`;

function isInGroup(
	userId: string,
	habit: HabitGroup,
	{ portfolioId, ...filter }: AccountFilter,
): SQL {
	const account = sql`user_id = ${userId} and portfolio_id = ${portfolioId} and grouped_into_id is null and deleted_at is null`;
	/**
	 * Entries and matching exits in one list by time. An entry is the first one
	 * after an exit when the row before it is an exit, and that exit is the latest.
	 * An entry comes before an exit of the same moment, because an entry follows
	 * only an earlier exit. A join of entries and exits compares each pair.
	 */
	const firstAfter = (outcome: TradeOutcome) =>
		sql`select id, entry_date, exit_at from (select id, at as entry_date, is_exit, lag(at) over by_time as exit_at, lag(is_exit) over by_time as follows_exit from (select id, entry_date as at, false as is_exit from trades where ${account} and status is distinct from ${TradeStatus.Pending} union all select id, ${exitTime}, true from trades where ${account} and status = ${TradeStatus.Closed} and ${tradeOutcome} = ${outcome}) events window by_time as (order by at, is_exit, id)) seen where not is_exit and follows_exit`;
	const afterLoss = firstAfter(TradeOutcome.Loss);
	const afterWin = firstAfter(TradeOutcome.Win);

	const place = DAY_ORDER_GROUPS.indexOf(habit) + 1;
	if (place > 0) {
		const day = zonedDay(sql`entry_date`, clockOf(filter));
		const isPlace =
			place === DAY_ORDER_GROUPS.length
				? sql`place >= ${place}`
				: sql`place = ${place}`;
		return isIn(
			sql`select id from (select id, row_number() over (partition by ${day} order by entry_date, id) as place from trades where ${account} and status is distinct from ${TradeStatus.Pending}) placed where ${isPlace}`,
		);
	}
	const wait = WAIT_WINDOWS.find(({ group }) => group === habit);
	if (wait) {
		const minutes = sql`extract(epoch from entry_date - exit_at) / 60`;
		const isBelow =
			wait.toMinutes === null
				? undefined
				: sql` and ${minutes} < ${wait.toMinutes}`;
		return isIn(
			sql`select id from (${afterLoss}) waited where ${minutes} >= ${wait.fromMinutes}${isBelow}`,
		);
	}
	const isAfterLoss = isIn(sql`select id from (${afterLoss}) after_loss`);
	const isAfterWin = isIn(sql`select id from (${afterWin}) after_win`);
	if (habit === HabitGroup.AfterLoss) return isAfterLoss;
	if (habit === HabitGroup.AfterWin)
		return sql`${isAfterWin} and not ${isAfterLoss}`;
	return sql`not ${isAfterWin} and not ${isAfterLoss}`;
}
