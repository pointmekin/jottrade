import { z } from "zod";
import { nextDayKey, toDayKey, WEEKDAY_NAMES, zoneOffsetMs } from "./date";

/**
 * When a trading day ends: at an hour from 0 to 23 on the clock of a time zone.
 * A scope of the analysis has the same two fields, so it is a clock too.
 */
export type DayClock = { timeZone: string; dayEndsAt: number };

export const MIDNIGHT = 0;
export const UTC_DAY: DayClock = { timeZone: "UTC", dayEndsAt: MIDNIGHT };

const NOON = 12;
const HOURS = 24;

export const dayEndsAtSchema = z
	.number()
	.int()
	.min(MIDNIGHT)
	.max(HOURS - 1);

const HOUR_MS = 3_600_000;
const DAY_MS = HOURS * HOUR_MS;

/**
 * How far the start of a day is from its own midnight. A day that ends in the
 * morning (05:00) ends on the next date, so 01:00 counts on the day before. A
 * day that ends from noon on (17:00) ends on its own date, so 20:00 counts on
 * the next day.
 */
export const dayStartHour = (dayEndsAt: number) =>
	dayEndsAt < NOON ? dayEndsAt : dayEndsAt - HOURS;

/** Which trading day is this? `YYYY-MM-DD`. `zonedDay` in src/db/trading-day-sql.ts is the same in SQL. */
export function tradingDay(at: Date, { timeZone, dayEndsAt }: DayClock) {
	if (dayEndsAt === MIDNIGHT) return toDayKey(at, timeZone);
	const wallTime = at.getTime() + zoneOffsetMs(at, timeZone);
	return new Date(wallTime - dayStartHour(dayEndsAt) * HOUR_MS)
		.toISOString()
		.slice(0, 10);
}

/** The first instant at which the clock of a zone shows a wall time, or a later one when the clock skips it. */
export function instantOf(wallTime: number, timeZone: string) {
	const reaches = (at: number) =>
		at + zoneOffsetMs(new Date(at), timeZone) >= wallTime;
	const offsets = [-DAY_MS, DAY_MS].map((near) =>
		zoneOffsetMs(new Date(wallTime + near), timeZone),
	);
	let early = wallTime - Math.max(...offsets);
	if (reaches(early)) return new Date(early);
	let late = wallTime - Math.min(...offsets);
	if (late + zoneOffsetMs(new Date(late), timeZone) === wallTime)
		return new Date(late);
	// The clock skips this time, so the day starts at the moment of the skip.
	while (late - early > 1) {
		const middle = Math.floor((early + late) / 2);
		if (reaches(middle)) late = middle;
		else early = middle;
	}
	return new Date(late);
}

const dayStartAt = (dayMs: number, { timeZone, dayEndsAt }: DayClock) =>
	instantOf(dayMs + dayStartHour(dayEndsAt) * HOUR_MS, timeZone);

const dayMsOf = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** The first instant of a trading day. */
export const tradingDayStart = (day: string, clock: DayClock) =>
	dayStartAt(dayMsOf(day), clock);

/** The last millisecond of a trading day. */
export const tradingDayEnd = (day: string, clock: DayClock) =>
	new Date(dayStartAt(dayMsOf(day) + DAY_MS, clock).getTime() - 1);

/** The first and the last instant of some days, as ISO strings for a period link or a scope. */
export const tradingDayBounds = (
	fromDay: string,
	toDayExclusive: string,
	clock: DayClock,
) => ({
	dateFrom: tradingDayStart(fromDay, clock).toISOString(),
	dateTo: new Date(
		tradingDayStart(toDayExclusive, clock).getTime() - 1,
	).toISOString(),
});

/** 0 is Sunday. The weekday follows the trading day; the hour stays the hour on the clock. */
export const tradingWeekday = (at: Date, clock: DayClock) =>
	new Date(dayMsOf(tradingDay(at, clock))).getUTCDay();

/** A filter can come from a page that is older than the setting, so both fields can be missing. */
export const clockOf = (filter: Partial<DayClock>): DayClock => ({
	timeZone: filter.timeZone ?? UTC_DAY.timeZone,
	dayEndsAt: filter.dayEndsAt ?? MIDNIGHT,
});

/** The day of a stored rule version, a rule check or an account. */
export const accountClock = (stored: {
	timezone: string;
	dayEndsAt?: number;
}): DayClock => ({
	timeZone: stored.timezone,
	dayEndsAt: stored.dayEndsAt ?? MIDNIGHT,
});

export const clockKey = ({ timeZone, dayEndsAt }: DayClock) =>
	`${timeZone}|${dayEndsAt}`;

export const isSameClock = (a: DayClock, b: DayClock) =>
	clockKey(a) === clockKey(b);

export const deviceClock = (): DayClock => ({
	timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
	dayEndsAt: MIDNIGHT,
});

type AccountDay = { reviewTimezone: string | null; dayEndsAt: number };

/**
 * The day that every screen with trades uses. With the default (midnight) that
 * is the day of the device, as before the setting existed. With another hour it
 * is the day of the account, on every device.
 */
export const screenClock = (
	account: AccountDay | undefined,
	device: DayClock = deviceClock(),
): DayClock =>
	account?.reviewTimezone && account.dayEndsAt
		? { timeZone: account.reviewTimezone, dayEndsAt: account.dayEndsAt }
		: device;

/** Each trade of several accounts has the clock of its own account. */
export type WithClock = { clock: DayClock };

const isInstant = (bound: string) => bound.includes("T");

/** The first instant of a bound that is an instant or a day. */
export const boundStart = (bound: string, clock: DayClock) =>
	isInstant(bound) ? bound : tradingDayStart(bound, clock).toISOString();

/** The last instant of a bound that is an instant or a day. */
export const boundEnd = (bound: string, clock: DayClock) =>
	isInstant(bound) ? bound : tradingDayEnd(bound, clock).toISOString();

const pad = (value: number) => String(value).padStart(2, "0");

/** "midnight", or "05:00". */
export const dayEndText = (dayEndsAt: number) =>
	dayEndsAt === MIDNIGHT ? "midnight" : `${pad(dayEndsAt)}:00`;

/** "Asia/Bangkok", with the end of the day when that is not midnight. */
export const zoneText = (timeZone: string, dayEndsAt = MIDNIGHT) =>
	dayEndsAt === MIDNIGHT
		? timeZone
		: `${timeZone}, day ends at ${dayEndText(dayEndsAt)}`;

/** "at midnight UTC and at 05:00 Asia/Bangkok". */
export const dayEndsText = (clocks: DayClock[]) =>
	clocks
		.map(({ timeZone, dayEndsAt }) => `at ${dayEndText(dayEndsAt)} ${timeZone}`)
		.join(" and ");

const DATE_NAME = new Intl.DateTimeFormat("en-US", {
	timeZone: "UTC",
	month: "short",
	day: "numeric",
});

const dateName = (day: string) => {
	const date = new Date(dayMsOf(day));
	return `${WEEKDAY_NAMES[date.getUTCDay()]}, ${DATE_NAME.format(date)}`;
};

/** One trade near the end of the day, with the date on the clock and the day that it counts on. */
export function dayEndExample(dayEndsAt: number, day: string) {
	const next = nextDayKey(day);
	if (dayEndsAt === MIDNIGHT)
		return `A trade at 23:00 on ${dateName(day)} counts on ${dateName(day)}. A trade at 01:00 on ${dateName(next)} counts on ${dateName(next)}.`;
	if (dayEndsAt >= NOON) {
		const time = dayEndsAt === HOURS - 1 ? "23:30" : `${pad(dayEndsAt + 1)}:00`;
		return `A trade at ${time} on ${dateName(day)} counts on ${dateName(next)}.`;
	}
	const time = dayEndsAt === 1 ? "00:30" : "01:00";
	return `A trade at ${time} on ${dateName(next)} counts on ${dateName(day)}.`;
}
