import { z } from "zod";
import { isNamedTimeZone, nextDayKey, previousDayKey } from "./date";
import { ReviewKind } from "./review";
import { dayEndsAtSchema } from "./trading-day";
export const reviewDaySchema = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/)
	.refine((value) => {
		const date = new Date(`${value}T00:00:00Z`);
		return (
			Number.isFinite(date.getTime()) &&
			date.toISOString().slice(0, 10) === value
		);
	}, "Invalid calendar date");
export const reviewScopeSchema = z.object({
	portfolioId: z.number().int().positive(),
	kind: z.enum(ReviewKind),
	start: reviewDaySchema,
});
export const reviewPreferencesSchema = z.object({
	portfolioId: z.number().int().positive(),
	/** A page that did not change the day leaves out the time zone and the hour. */
	timezone: z
		.string()
		.refine(isNamedTimeZone, "Invalid IANA timezone")
		.optional(),
	weekStartsOn: z.union([z.literal(0), z.literal(1)]),
	/** A page from before the setting does not send it, and that must not clear it. */
	dayEndsAt: dayEndsAtSchema.optional(),
});
export type ReviewPreferencesInput = z.infer<typeof reviewPreferencesSchema>;
export function reviewPeriod(
	day: string,
	kind: ReviewKind,
	weekStartsOn: number,
) {
	let start = reviewDaySchema.parse(day);
	if (kind === ReviewKind.Weekly) {
		let weekday = new Date(`${start}T00:00:00Z`).getUTCDay();
		while (weekday !== weekStartsOn) {
			start = previousDayKey(start);
			weekday = new Date(`${start}T00:00:00Z`).getUTCDay();
		}
	}
	let end = nextDayKey(start);
	if (kind === ReviewKind.Weekly)
		for (let index = 1; index < 7; index++) end = nextDayKey(end);
	return { periodStart: start, periodEndExclusive: end };
}

const utcFormat = (options: Intl.DateTimeFormatOptions) =>
	new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" });
const DAY_HEADING = utcFormat({
	weekday: "long",
	month: "short",
	day: "numeric",
});
const DAY_ROW = utcFormat({ weekday: "short", month: "short", day: "numeric" });
const RANGE = utcFormat({ month: "short", day: "numeric" });

const dayDate = (day: string) => new Date(`${day}T00:00:00Z`);

const yearOf = (day: string, today: string) =>
	day.slice(0, 4) === today.slice(0, 4) ? "" : `, ${day.slice(0, 4)}`;

export type ReviewDays = { start: string; endExclusive: string };

const isDay = ({ start, endExclusive }: ReviewDays) =>
	nextDayKey(start) === endExclusive;

function rangeText({ start, endExclusive }: ReviewDays, today: string) {
	const last = previousDayKey(endExclusive);
	// The formatter adds both years itself to a week across New Year.
	const isOneYear = start.slice(0, 4) === last.slice(0, 4);
	const range = isOneYear
		? RANGE.formatRange(dayDate(start), dayDate(last))
		: `${RANGE.format(dayDate(start))} – ${RANGE.format(dayDate(last))}`;
	return `${range}${yearOf(last, today)}`;
}

/** "Wednesday, Dec 23" for a day, "Dec 14 – 20" for a week. The year only when it is not this year. */
export const reviewHeading = (days: ReviewDays, today: string) =>
	isDay(days)
		? `${DAY_HEADING.format(dayDate(days.start))}${yearOf(days.start, today)}`
		: rangeText(days, today);

/** "Wed Dec 23" for a day, "Dec 14 – 20" for a week. */
export const reviewRowLabel = (days: ReviewDays, today: string) =>
	isDay(days)
		? `${DAY_ROW.format(dayDate(days.start)).replace(",", "")}${yearOf(days.start, today)}`
		: rangeText(days, today);

/** The day or week before or after. */
export function shiftReviewDay(
	day: string,
	kind: ReviewKind,
	direction: 1 | -1,
) {
	const steps = kind === ReviewKind.Weekly ? 7 : 1;
	const step = direction === 1 ? nextDayKey : previousDayKey;
	let next = day;
	for (let index = 0; index < steps; index++) next = step(next);
	return next;
}
