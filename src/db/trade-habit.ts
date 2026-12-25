import { and, type SQL, sql } from "drizzle-orm";
import { trades } from "@/db/schema";
import { zonedDay } from "@/db/trading-day-sql";
import type { AccountFilter } from "@/lib/analysis-scope";
import {
	DAY_ORDER_GROUPS,
	HabitGroup,
	SESSION_WINDOWS,
	type TradingSession,
	WAIT_WINDOWS,
} from "@/lib/insights";
import { TradeStatus } from "@/lib/trade";
import { clockOf } from "@/lib/trading-day";

/** The columns are UTC timestamps, so the hour needs no timezone. */
export function sessionCondition(session: TradingSession | undefined) {
	const window = SESSION_WINDOWS.find((item) => item.session === session);
	if (!window) return undefined;
	return sql`extract(hour from ${trades.entryDate}) >= ${window.fromHour} and extract(hour from ${trades.entryDate}) < ${window.toHour}`;
}

const exitTime = sql`coalesce(exit_date, entry_date)`;

/**
 * The same groups as `sequenceGroups`, `dayOrderGroups` and `waitGroups` in
 * src/lib/insights.ts. They read the whole account, not only the filtered
 * trades. `habit-filter.integration.test.ts` compares both.
 */
export function habitCondition(
	userId: string,
	{ habits, ...filter }: AccountFilter,
): SQL | undefined {
	return and(
		...(habits ?? []).map((habit) => isInGroup(userId, habit, filter)),
	);
}

function isInGroup(
	userId: string,
	habit: HabitGroup,
	{ portfolioId, ...filter }: AccountFilter,
): SQL {
	const account = sql`user_id = ${userId} and portfolio_id = ${portfolioId} and grouped_into_id is null`;
	const entries = sql`select id, entry_date, lag(entry_date) over (order by entry_date, id) as previous_entry from trades where ${account} and status is distinct from ${TradeStatus.Pending}`;
	/** The latest matching exit between the entry before and this entry. */
	const firstAfter = (result: SQL) =>
		sql`select entry.id, entry.entry_date, max(closed.at) as exit_at from (${entries}) entry join (select ${exitTime} as at from trades where ${account} and status = ${TradeStatus.Closed} and ${result}) closed on closed.at < entry.entry_date and (entry.previous_entry is null or closed.at >= entry.previous_entry) group by entry.id, entry.entry_date`;
	const afterLoss = firstAfter(sql`net_pnl < 0`);
	const afterWin = firstAfter(sql`net_pnl > 0`);

	const place = DAY_ORDER_GROUPS.indexOf(habit) + 1;
	if (place > 0) {
		const day = zonedDay(sql`entry_date`, clockOf(filter));
		const isPlace =
			place === DAY_ORDER_GROUPS.length
				? sql`place >= ${place}`
				: sql`place = ${place}`;
		return sql`${trades.id} in (select id from (select id, row_number() over (partition by ${day} order by entry_date, id) as place from trades where ${account} and status is distinct from ${TradeStatus.Pending}) placed where ${isPlace})`;
	}
	const wait = WAIT_WINDOWS.find(({ group }) => group === habit);
	if (wait) {
		const minutes = sql`extract(epoch from entry_date - exit_at) / 60`;
		const isBelow =
			wait.toMinutes === null
				? undefined
				: sql` and ${minutes} < ${wait.toMinutes}`;
		return sql`${trades.id} in (select id from (${afterLoss}) waited where ${minutes} >= ${wait.fromMinutes}${isBelow})`;
	}
	const isAfterLoss = sql`${trades.id} in (select id from (${afterLoss}) after_loss)`;
	const isAfterWin = sql`${trades.id} in (select id from (${afterWin}) after_win)`;
	if (habit === HabitGroup.AfterLoss) return isAfterLoss;
	if (habit === HabitGroup.AfterWin)
		return sql`${isAfterWin} and not ${isAfterLoss}`;
	return sql`not ${isAfterWin} and not ${isAfterLoss}`;
}
