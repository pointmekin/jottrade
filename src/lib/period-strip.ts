import type { DailyResults } from "./calendar-days";
import { nextDayKey } from "./date";
import {
	PeriodPreset,
	type PeriodSelection,
	resolvePeriod,
	STRIP_PRESET_DAYS,
} from "./period";
import { type DayClock, tradingDay, tradingDayStart } from "./trading-day";

/** Trading days, `YYYY-MM-DD`. Both ends are in the range. */
export type DayRange = { from: string; to: string };

/** The days that the strip asks for. Without `from`, it starts at the first trade. */
export type StripRequest = { from?: string; to: string };

/** What one step of the strip chooses: a day of the period, or a month of the calendar. */
export const StripUnit = { Day: "day", Month: "month" } as const;

export type StripUnit = (typeof StripUnit)[keyof typeof StripUnit];

/** The limits of the strip. A mistyped year, such as 0026 or 9999, must not make a strip of 2000 years. */
export const FIRST_DAY = "1970-01-01";
export const LAST_DAY = "2100-12-31";

export const isInLimits = (day: string) =>
	day.length === FIRST_DAY.length && day >= FIRST_DAY && day <= LAST_DAY;

const DAY_MS = 86_400_000;

const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY_MS;

const toKey = (number: number) =>
	new Date(number * DAY_MS).toISOString().slice(0, 10);

export const addDays = (day: string, count: number) =>
	toKey(dayNumber(day) + count);

const daysBetween = (from: string, to: string) =>
	dayNumber(to) - dayNumber(from);

export const rangeLength = ({ from, to }: DayRange) =>
	daysBetween(from, to) + 1;

const earliest = (a: string, b: string) => (a < b ? a : b);
const latest = (a: string, b: string) => (a > b ? a : b);

export const sameRange = (a: DayRange, b: DayRange) =>
	a.from === b.from && a.to === b.to;

const contains = (outer: StripRequest, inner: { from?: string; to: string }) =>
	inner.to <= outer.to &&
	(!outer.from || (inner.from !== undefined && inner.from >= outer.from));

/** The chosen days. An open start has no `from`; an open end is today. */
export function selectedDays(
	selection: PeriodSelection,
	today: string,
	clock: DayClock,
): StripRequest {
	const { from, to } = resolvePeriod(
		selection,
		clock,
		tradingDayStart(today, clock),
	);
	const dayOf = (date: Date) =>
		earliest(latest(tradingDay(date, clock), FIRST_DAY), LAST_DAY);
	const fromDay = from ? dayOf(from) : undefined;
	if (to) return { from: fromDay, to: dayOf(to) };
	return { from: fromDay, to: fromDay ? latest(fromDay, today) : today };
}

/**
 * The last six months, or the chosen days when they are not all in there. It
 * never shows less than six months, so there is always room to drag.
 */
export function stripRequest(chosen: StripRequest, today: string) {
	const recent = { from: addDays(today, 1 - STRIP_PRESET_DAYS), to: today };
	if (contains(recent, chosen)) return recent;
	return {
		from: chosen.from && earliest(chosen.from, startBefore(chosen.to)),
		to: chosen.to,
	};
}

const startBefore = (to: string) =>
	latest(addDays(to, 1 - STRIP_PRESET_DAYS), FIRST_DAY);

/** Keeps the days on screen after a drag inside them, so the bars do not jump under the pointer. */
export const heldRequest = (
	held: StripRequest | undefined,
	chosen: StripRequest,
	today: string,
) =>
	held && chosen.from && contains(held, chosen)
		? held
		: stripRequest(chosen, today);

/**
 * The days on screen. An open start begins at the first day with a trade, or at
 * the chosen days when the filters leave no trade before them.
 */
export function stripDays(
	request: StripRequest,
	results: DailyResults,
	chosenFrom?: string,
): DayRange {
	if (request.from) return { from: request.from, to: request.to };
	const days = Object.keys(results).sort((a, b) => a.localeCompare(b));
	const to = latest(request.to, days.at(-1) ?? request.to);
	const first = earliest(days[0] ?? to, chosenFrom ?? to);
	return { from: earliest(first, startBefore(to)), to };
}

export const clampRange = (range: DayRange, limits: DayRange): DayRange => ({
	from: latest(range.from, limits.from),
	to: earliest(range.to, limits.to),
});

/** Half-open days for the server. Several accounts start a day on their own clocks, so their bounds stay days. */
export const halfOpenDays = ({ from, to }: StripRequest) => ({
	from,
	to: nextDayKey(to),
});

/** Half-open instants for the server. */
export const toInstants = (days: StripRequest, clock: DayClock) => {
	const { from, to } = halfOpenDays(days);
	return {
		from: from && tradingDayStart(from, clock).toISOString(),
		to: tradingDayStart(to, clock).toISOString(),
	};
};

/** The day under a point, from 0 (left edge) to 1 (right edge). */
export function dayAt(ratio: number, days: DayRange) {
	const length = rangeLength(days);
	const index = Math.floor(ratio * length);
	return addDays(days.from, Math.min(Math.max(index, 0), length - 1));
}

/** Where a day starts and ends on the strip, from 0 to 1. */
export function rangePosition(range: DayRange, days: DayRange) {
	const length = rangeLength(days);
	const start = daysBetween(days.from, range.from) / length;
	return { start, end: start + rangeLength(range) / length };
}

/** A position on the strip, from 0 to 1, for a style. */
export const percent = (position: number) => `${position * 100}%`;

export function monthRange(year: number, month: number, today: string) {
	const from = new Date(Date.UTC(year, month - 1, 1))
		.toISOString()
		.slice(0, 10);
	const to = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
	return { from, to: from <= today ? earliest(to, today) : to };
}

const monthOf = (day: string) => ({
	year: Number(day.slice(0, 4)),
	month: Number(day.slice(5, 7)),
});

/** The days between the two ends of a drag, in either direction. */
export function dragRange(
	anchor: string,
	day: string,
	unit: StripUnit,
	today: string,
): DayRange {
	if (unit === StripUnit.Month) {
		const { year, month } = monthOf(day);
		return monthRange(year, month, today);
	}
	return { from: earliest(anchor, day), to: latest(anchor, day) };
}

/** Moves the chosen days and keeps their number. It stops at `last`. */
export function shiftRange(
	range: DayRange,
	steps: number,
	unit: StripUnit,
	last: string,
	today: string,
): DayRange {
	if (unit === StripUnit.Month) {
		const { year, month } = monthOf(range.from);
		const next = monthRange(year, month + steps, today);
		return next.from > last ? range : next;
	}
	const room = daysBetween(range.to, last);
	const move = Math.min(steps, Math.max(room, 0));
	return { from: addDays(range.from, move), to: addDays(range.to, move) };
}

const MAX_TICKS = 6;
/** A label past this point would leave the strip at the right. */
const LAST_TICK = 0.93;
const YEAR_DAYS = 366;

/** The months that start on the strip, at a position from 0 to 1. A strip of more than a year names the year. */
export function monthTicks(days: DayRange) {
	const length = rangeLength(days);
	const { year, month } = monthOf(days.from);
	const ticks = Array.from({ length: Math.ceil(length / 28) + 1 }, (_, i) =>
		new Date(Date.UTC(year, month - 1 + i, 1)).toISOString().slice(0, 10),
	)
		.map((day) => ({
			day,
			label:
				length > YEAR_DAYS
					? `${monthName(day)} ${day.slice(0, 4)}`
					: monthName(day),
			position: daysBetween(days.from, day) / length,
		}))
		.filter(({ position }) => position >= 0 && position <= LAST_TICK);
	const every = Math.ceil(ticks.length / MAX_TICKS);
	return ticks.filter((_, index) => index % every === 0);
}

/** A period with exact instants can cut a day, so the count of whole days would differ from the page. */
export function hasWholeDays(selection: PeriodSelection, clock: DayClock) {
	const { from, to } = resolvePeriod(selection, clock);
	if ([from, to].some((date) => date && !isInLimits(tradingDay(date, clock))))
		return false;
	const isDayStart = (date: Date) =>
		tradingDayStart(tradingDay(date, clock), clock).getTime() ===
		date.getTime();
	return (
		(!from || isDayStart(from)) &&
		(!to || isDayStart(new Date(to.getTime() + 1)))
	);
}

/** Trades and result of the chosen days, by the calendar rules. */
export function summarizeDays(results: DailyResults, range: DayRange) {
	let trades = 0;
	let netPnl = 0;
	for (const [day, result] of Object.entries(results)) {
		if (day < range.from || day > range.to) continue;
		trades += result.tradeCount;
		netPnl += result.netPnl ?? 0;
	}
	return { trades, netPnl };
}

export const toPeriodSelection = ({ from, to }: DayRange): PeriodSelection => ({
	preset: PeriodPreset.Custom,
	from,
	to,
});

const dayFormat = new Intl.DateTimeFormat("en-US", {
	timeZone: "UTC",
	month: "short",
	day: "numeric",
});

const monthFormat = new Intl.DateTimeFormat("en-US", {
	timeZone: "UTC",
	month: "short",
});

const monthName = (day: string) =>
	monthFormat.format(new Date(`${day}T00:00:00Z`));

const formatDay = (day: string) =>
	dayFormat.format(new Date(`${day}T00:00:00Z`));

/** "Dec 13", and "Dec 13, 2025" when it is not this year. */
export function dayLabel(day: string, today: string) {
	const year = day.slice(0, 4);
	return year === today.slice(0, 4)
		? formatDay(day)
		: `${formatDay(day)}, ${year}`;
}

/** "Oct 1 – Dec 24". The year stands at each end when the ends differ, else once. */
export function rangeLabel({ from, to }: DayRange, today: string) {
	if (from === to) return dayLabel(to, today);
	if (from.slice(0, 4) === to.slice(0, 4))
		return `${formatDay(from)} – ${dayLabel(to, today)}`;
	return `${dayLabel(from, to)} – ${dayLabel(to, from)}`;
}
