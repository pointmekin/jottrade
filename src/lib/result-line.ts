import { type EquityPoint, realizedAt } from "./analytics";
import type { InsightTrade } from "./insight-groups";
import { traderNote } from "./trade-note";
import { tradingDay, type WithClock } from "./trading-day";

/** What the journal adds to one day of the result line. */
export type JournalDay = {
	day: string;
	/** The sum of the R of the trades that closed on the day. */
	r: number;
	noteCount: number;
	firstNote: string | null;
};

export function journalDays(
	trades: (InsightTrade & WithClock & { notes: string | null })[],
): JournalDay[] {
	const days = new Map<string, JournalDay>();
	const inOrder = [...trades].sort(
		(a, b) => realizedAt(a).getTime() - realizedAt(b).getTime() || a.id - b.id,
	);
	for (const trade of inOrder) {
		const day = tradingDay(realizedAt(trade), trade.clock);
		const known = days.get(day) ?? { day, r: 0, noteCount: 0, firstNote: null };
		const note = traderNote(trade.notes);
		days.set(day, {
			day,
			r: known.r + (trade.r ?? 0),
			noteCount: known.noteCount + (note ? 1 : 0),
			firstNote: known.firstNote ?? note,
		});
	}
	return [...days.values()];
}

export const LineUnit = {
	Money: "money",
	R: "r",
	Balance: "balance",
} as const;
export type LineUnit = (typeof LineUnit)[keyof typeof LineUnit];

export type LinePoint = {
	day: string;
	/** From 0 to 1 on the time axis. */
	x: number;
	value: number;
	change: number;
	/** The fall from the last peak of the result, never below zero. Deposits and withdrawals do not count. */
	drop: number;
	noteCount: number;
	firstNote: string | null;
};

const DAY_MS = 86_400_000;
const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY_MS;

/** One step for each day of the curve. Its first point is the day before the first result. */
export function linePoints(
	curve: EquityPoint[],
	journal: JournalDay[],
	unit: LineUnit,
): LinePoint[] {
	const [first] = curve;
	const last = curve.at(-1);
	if (!first || !last) return [];
	const dayOf = new Map(journal.map((item) => [item.day, item]));
	const start = dayNumber(first.date);
	const span = dayNumber(last.date) - start || 1;
	let totalR = 0;
	let peak = 0;
	let previous = unit === LineUnit.Balance ? first.balance : 0;
	return curve.map((point) => {
		const own = dayOf.get(point.date);
		totalR += own?.r ?? 0;
		const result = unit === LineUnit.R ? totalR : point.performance;
		const value = unit === LineUnit.Balance ? point.balance : result;
		peak = Math.max(peak, result);
		const change = value - previous;
		previous = value;
		return {
			day: point.date,
			x: (dayNumber(point.date) - start) / span,
			value,
			change,
			drop: peak - result,
			noteCount: own?.noteCount ?? 0,
			firstNote: own?.firstNote ?? null,
		};
	});
}

export const deepestDrop = (points: LinePoint[]) =>
	Math.max(0, ...points.map((point) => point.drop));

/** The last step at or before a place on the time axis. */
export function pointAt(points: LinePoint[], x: number) {
	const after = points.findIndex((point) => point.x > x);
	if (after === -1) return points.length - 1;
	return Math.max(0, after - 1);
}

export type AxisTick = { x: number; day: string };

const TICK_MONTH_DAYS = 45;
const SHORT_TICKS = 4;
/** The label of the first day needs this part of the axis on a phone. */
const FIRST_TICK_ROOM = 0.16;

/** The first day and then the first of each month for a long line, else some days with the same distance. */
export function axisTicks(points: LinePoint[], limit: number): AxisTick[] {
	const [first] = points;
	const last = points.at(-1);
	if (!first || !last || first.day === last.day) return [];
	const start = dayNumber(first.day);
	const span = dayNumber(last.day) - start;
	const dayAt = (offset: number) =>
		new Date((start + offset) * DAY_MS).toISOString().slice(0, 10);
	const offsets: number[] = [];
	if (span < TICK_MONTH_DAYS) {
		const step = Math.max(1, Math.ceil(span / SHORT_TICKS));
		for (let offset = 0; offset < span; offset += step) offsets.push(offset);
	} else {
		for (let offset = 1; offset < span; offset++)
			if (dayAt(offset).endsWith("-01")) offsets.push(offset);
		const months = offsets.filter((offset) => offset / span >= FIRST_TICK_ROOM);
		const every = Math.ceil(months.length / (limit - 1));
		const shown = months.filter((_, index) => index % every === 0);
		offsets.splice(0, offsets.length, 0, ...shown);
	}
	return offsets.map((offset) => ({ x: offset / span, day: dayAt(offset) }));
}

const DAY = new Intl.DateTimeFormat("en-US", {
	timeZone: "UTC",
	month: "short",
	day: "numeric",
});

/** A day key is a civil date, so it formats in UTC to keep the same date. */
export const lineDayText = (day: string) =>
	DAY.format(new Date(`${day}T00:00:00Z`));

/** A place from 0 to 1 as a CSS length. */
export const share = (place: number) => `${(place * 100).toFixed(3)}%`;

/** The look of a result line in a plot that stretches to its box. */
export const RESULT_STROKE = {
	fill: "none",
	strokeWidth: "1.5",
	strokeLinejoin: "round",
	vectorEffect: "non-scaling-stroke",
} as const;
