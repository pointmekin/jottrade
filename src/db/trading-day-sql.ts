import { type SQLWrapper, sql } from "drizzle-orm";
import { type DayClock, dayStartHour } from "@/lib/trading-day";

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

/** 0 is Sunday, the same as `tradingWeekday`. */
export const zonedWeekday = (column: SQLWrapper, clock: DayClock) =>
	sql`extract(dow from ${dayTime(column, clock)})`;

/** The hour on the clock, which the end of the trading day does not move. */
export const zonedHour = (column: SQLWrapper, { timeZone }: DayClock) =>
	sql`extract(hour from ${wallTime(column, timeZone)})`;
