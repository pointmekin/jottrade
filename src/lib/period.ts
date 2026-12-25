import {
	type DayClock,
	tradingDay,
	tradingDayEnd,
	tradingDayStart,
} from "./trading-day";

export const PeriodPreset = {
	All: "all",
	Last7Days: "7d",
	Last30Days: "30d",
	Last90Days: "90d",
	Last180Days: "180d",
	ThisMonth: "mtd",
	LastMonth: "last-month",
	YearToDate: "ytd",
	LastYear: "last-year",
	Custom: "custom",
} as const;

export type PeriodPreset = (typeof PeriodPreset)[keyof typeof PeriodPreset];

export const PERIOD_PRESET_LABELS: Record<PeriodPreset, string> = {
	[PeriodPreset.All]: "All time",
	[PeriodPreset.Last7Days]: "Last 7 days",
	[PeriodPreset.Last30Days]: "Last 30 days",
	[PeriodPreset.Last90Days]: "Last 90 days",
	[PeriodPreset.Last180Days]: "Last 180 days",
	[PeriodPreset.ThisMonth]: "This month",
	[PeriodPreset.LastMonth]: "Last month",
	[PeriodPreset.YearToDate]: "Year to date",
	[PeriodPreset.LastYear]: "Last year",
	[PeriodPreset.Custom]: "Custom range",
};

/** A visit without a period in its address opens on the last three months. */
export const DEFAULT_PERIOD = PeriodPreset.Last90Days;

/** The period strip shows as many days as its longest button chooses. */
export const STRIP_PRESET_DAYS = 180;

/** A resolved window. `null` means unbounded on that side. */
export type PeriodRange = { from: Date | null; to: Date | null };

/** URL/search-param shape. `from` and `to` only apply to the custom preset. */
export type PeriodSelection = {
	preset?: PeriodPreset;
	from?: string;
	to?: string;
};

/** A link can send an exact instant, for example a day that an old rule version ended at another hour. */
const isInstant = (value: string | undefined) => value?.includes("T");

/** Null for a text that is not a date. A day past the end of its month counts on, as `Date` does. */
function dayOf(value: string | undefined) {
	if (!value) return null;
	const parsed = new Date(`${value}T00:00:00`);
	if (Number.isNaN(parsed.getTime())) return null;
	return utcDay(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
}

function utcDay(year: number, monthIndex: number, day: number) {
	const date = new Date(0);
	date.setUTCFullYear(year, monthIndex, day);
	return date.toISOString().slice(0, 10);
}

const daysBefore = (day: string, count: number) =>
	utcDay(
		Number(day.slice(0, 4)),
		Number(day.slice(5, 7)) - 1,
		Number(day.slice(8)) - count,
	);

/** The first and the last trading day of a preset. */
function presetDays(preset: PeriodPreset, today: string) {
	const year = Number(today.slice(0, 4));
	const monthIndex = Number(today.slice(5, 7)) - 1;
	switch (preset) {
		case PeriodPreset.Last7Days:
			return { from: daysBefore(today, 6), to: today };
		case PeriodPreset.Last30Days:
			return { from: daysBefore(today, 29), to: today };
		case PeriodPreset.Last90Days:
			return { from: daysBefore(today, 89), to: today };
		case PeriodPreset.Last180Days:
			return { from: daysBefore(today, STRIP_PRESET_DAYS - 1), to: today };
		case PeriodPreset.ThisMonth:
			return { from: utcDay(year, monthIndex, 1), to: today };
		case PeriodPreset.LastMonth:
			return {
				from: utcDay(year, monthIndex - 1, 1),
				to: utcDay(year, monthIndex, 0),
			};
		case PeriodPreset.YearToDate:
			return { from: utcDay(year, 0, 1), to: today };
		case PeriodPreset.LastYear:
			return { from: utcDay(year - 1, 0, 1), to: utcDay(year - 1, 11, 31) };
		default:
			return null;
	}
}

function customRange(
	{ from, to }: PeriodSelection,
	clock: DayClock,
): PeriodRange {
	const bound = (
		value: string | undefined,
		dayBound: (day: string, clock: DayClock) => Date,
	) => {
		if (value && isInstant(value)) {
			const at = new Date(value);
			return Number.isNaN(at.getTime()) ? null : at;
		}
		const day = dayOf(value);
		return day ? dayBound(day, clock) : null;
	};
	return { from: bound(from, tradingDayStart), to: bound(to, tradingDayEnd) };
}

/** The instants of a period. Its days, weeks and months are trading days of the clock. */
export function resolvePeriod(
	selection: PeriodSelection | undefined,
	clock: DayClock,
	now: Date = new Date(),
): PeriodRange {
	const preset = selection?.preset ?? PeriodPreset.All;
	if (selection && preset === PeriodPreset.Custom)
		return customRange(selection, clock);
	const days = presetDays(preset, tradingDay(now, clock));
	if (!days) return { from: null, to: null };
	return {
		from: tradingDayStart(days.from, clock),
		to: tradingDayEnd(days.to, clock),
	};
}

/**
 * The same period as trading days, for several accounts: each starts and ends a
 * day on its own clock. An exact instant of a link stays an instant.
 */
export function periodDays(
	selection: PeriodSelection | undefined,
	clock: DayClock,
	now: Date = new Date(),
): { from?: string; to?: string } {
	const preset = selection?.preset ?? PeriodPreset.All;
	if (selection && preset === PeriodPreset.Custom)
		return { from: customDay(selection.from), to: customDay(selection.to) };
	return presetDays(preset, tradingDay(now, clock)) ?? {};
}

function customDay(value: string | undefined) {
	if (!value || !isInstant(value)) return dayOf(value) ?? undefined;
	const at = new Date(value);
	return Number.isNaN(at.getTime()) ? undefined : at.toISOString();
}

const DAY_NAME = new Intl.DateTimeFormat("en-US", {
	timeZone: "UTC",
	month: "short",
	day: "numeric",
	year: "numeric",
});

export function describePeriod(
	selection: PeriodSelection | undefined,
	clock: DayClock,
): string {
	const preset = selection?.preset ?? PeriodPreset.All;
	if (preset !== PeriodPreset.Custom) return PERIOD_PRESET_LABELS[preset];

	const { from, to } = resolvePeriod(selection, clock);
	if (!from && !to) return "Custom range";

	const format = (date: Date) =>
		DAY_NAME.format(new Date(`${tradingDay(date, clock)}T00:00:00Z`));

	if (from && to) return `${format(from)} – ${format(to)}`;
	if (from) return `From ${format(from)}`;
	return `Until ${format(to as Date)}`;
}
