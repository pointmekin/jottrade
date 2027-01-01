import { type SQLWrapper, sql } from "drizzle-orm";
import { trades } from "@/db/schema";
import {
	clockOf,
	type DayClock,
	dayStartHour,
	isSameClock,
} from "@/lib/trading-day";

/** The columns are UTC timestamps without a zone. */
const wallTime = (column: SQLWrapper, timeZone: string) =>
	sql`${column} at time zone 'UTC' at time zone ${timeZone}`;

/** The wall time, moved so that a trading day starts at midnight. */
function dayTime(column: SQLWrapper, { timeZone, dayEndsAt }: DayClock) {
	const hours = dayStartHour(dayEndsAt);
	return hours
		? sql`((${wallTime(column, timeZone)}) - make_interval(hours => ${hours}::int))`
		: wallTime(column, timeZone);
}

/** The trading day of a timestamp, the same as `tradingDay` in src/lib/trading-day.ts. */
export const zonedDay = (column: SQLWrapper, clock: DayClock) =>
	sql<string>`to_char(${dayTime(column, clock)}, 'YYYY-MM-DD')`;

/** The trading day of a row of `trades`, each on the clock of its own account. Every clock must be in the list. */
export function accountDay(
	column: SQLWrapper,
	accounts: (Partial<DayClock> & { portfolioId: number })[],
) {
	const clocks = accounts.map(clockOf);
	const [first = clockOf({})] = clocks;
	if (clocks.every((clock) => isSameClock(clock, first)))
		return zonedDay(column, first);
	const cases = sql.join(
		accounts.map(
			({ portfolioId }, index) =>
				sql`when ${portfolioId}::int then ${zonedDay(column, clocks[index])}`,
		),
		sql.raw(" "),
	);
	return sql<string>`case ${trades}.${sql.identifier("portfolio_id")} ${cases} end`;
}

/** No time zone is or was this far from UTC. The largest offset is 15:56 (Manila before 1845). */
const OFFSET_LIMIT_HOURS = 16;

/**
 * True for each timestamp on these trading days, and for some just outside them.
 * It needs no time zone rules, so it cannot leave out a row that `tradingDay` keeps.
 * Use it to load fewer rows, and let `tradingDay` make the decision.
 */
export function nearTradingDays(
	column: SQLWrapper,
	days: { from: string; toExclusive: string },
	{ dayEndsAt }: DayClock,
) {
	const start = dayStartHour(dayEndsAt);
	const bound = (day: string, hours: number) =>
		sql`${day}::timestamp + make_interval(hours => ${hours}::int)`;
	return sql`(${column} >= ${bound(days.from, start - OFFSET_LIMIT_HOURS)} and ${column} < ${bound(days.toExclusive, start + OFFSET_LIMIT_HOURS)})`;
}

/** 0 is Sunday, the same as `tradingWeekday`. */
export const zonedWeekday = (column: SQLWrapper, clock: DayClock) =>
	sql`extract(dow from ${dayTime(column, clock)})`;

/** The time on the clock, as a PostgreSQL `time`. */
export const zonedTime = (column: SQLWrapper, timeZone: string) =>
	sql`(${wallTime(column, timeZone)})::time`;

/** The hour on the clock, which the end of the trading day does not move. */
export const zonedHour = (column: SQLWrapper, { timeZone }: DayClock) =>
	sql`extract(hour from ${wallTime(column, timeZone)})`;
