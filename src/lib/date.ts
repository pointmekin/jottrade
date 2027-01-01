const DATE_LOCALE = "en-US-u-ca-gregory-nu-latn";

function pad2(value: number): string {
	return String(value).padStart(2, "0");
}

function partValue(parts: Intl.DateTimeFormatPart[], type: string): string {
	return parts.find((part) => part.type === type)?.value ?? "";
}

const ZONE_LIMIT = 500;

/** A formatter is slow to make, and one history asks for a day thousands of times. */
function partsOf(options: Intl.DateTimeFormatOptions) {
	const formatters = new Map<string, Intl.DateTimeFormat>();
	return (date: Date, timeZone: string) => {
		let formatter = formatters.get(timeZone);
		if (!formatter) {
			formatter = new Intl.DateTimeFormat(DATE_LOCALE, {
				...options,
				timeZone,
			});
			// A name can come from a request in any case, so the store must not grow without end.
			if (formatters.size >= ZONE_LIMIT) formatters.clear();
			formatters.set(timeZone, formatter);
		}
		return formatter.formatToParts(date);
	};
}

const dayParts = partsOf({
	year: "numeric",
	month: "2-digit",
	day: "2-digit",
});

const timeParts = partsOf({
	year: "numeric",
	month: "2-digit",
	day: "2-digit",
	hour: "2-digit",
	minute: "2-digit",
	second: "2-digit",
	hourCycle: "h23",
});

const textParts = partsOf({
	weekday: "short",
	year: "numeric",
	month: "short",
	day: "numeric",
	hour: "2-digit",
	minute: "2-digit",
	hourCycle: "h23",
});

export function isValidTimeZone(timeZone: string): boolean {
	try {
		new Intl.DateTimeFormat(DATE_LOCALE, { timeZone });
		return true;
	} catch {
		return false;
	}
}

/** Not "+07:00": PostgreSQL counts the sign of an offset the other way round. */
export const isNamedTimeZone = (timeZone: string) =>
	/^[a-z]/i.test(timeZone) && isValidTimeZone(timeZone);

/** The civil YYYY-MM-DD of an instant. A screen asks `tradingDay` instead, which knows when the day ends. */
export function toDayKey(date: Date, timeZone = "UTC"): string {
	const parts = dayParts(date, timeZone);
	// `Intl` does not pad the year, and day keys sort and parse only with four digits.
	const year = partValue(parts, "year").padStart(4, "0");
	return `${year}-${partValue(parts, "month")}-${partValue(parts, "day")}`;
}

/** The wall time of a zone minus UTC at an instant. */
export function zoneOffsetMs(date: Date, timeZone: string): number {
	const parts = timeParts(date, timeZone);
	const wallTime = new Date(0);
	// `Date.UTC` reads a year below 100 as 19xx, and a mistyped address can have one.
	wallTime.setUTCFullYear(
		Number(partValue(parts, "year")),
		Number(partValue(parts, "month")) - 1,
		Number(partValue(parts, "day")),
	);
	wallTime.setUTCHours(
		Number(partValue(parts, "hour")),
		Number(partValue(parts, "minute")),
		Number(partValue(parts, "second")),
	);
	return wallTime.getTime() - Math.floor(date.getTime() / 1000) * 1000;
}

export function previousDayKey(day: string): string {
	const date = new Date(`${day}T00:00:00Z`);
	date.setUTCDate(date.getUTCDate() - 1);
	return date.toISOString().slice(0, 10);
}

export function nextDayKey(day: string): string {
	const date = new Date(`${day}T00:00:00Z`);
	date.setUTCDate(date.getUTCDate() + 1);
	return date.toISOString().slice(0, 10);
}

export function isWeekdayKey(day: string): boolean {
	const dayOfWeek = new Date(`${day}T00:00:00Z`).getUTCDay();
	return dayOfWeek !== 0 && dayOfWeek !== 6;
}

/** Indexed by `getUTCDay()` and by SQL `extract(dow ...)`: 0 is Sunday. */
export const WEEKDAY_NAMES = [
	"Sunday",
	"Monday",
	"Tuesday",
	"Wednesday",
	"Thursday",
	"Friday",
	"Saturday",
] as const;

export const hourLabel = (hour: number) =>
	`${String(hour).padStart(2, "0")}:00`;

/** The minute of the day on the clock, from 0 to 1439. */
export const zonedMinute = (date: Date, timeZone: string) => {
	const wallTime = new Date(date.getTime() + zoneOffsetMs(date, timeZone));
	return wallTime.getUTCHours() * 60 + wallTime.getUTCMinutes();
};

/** The hour on the clock, which the end of the trading day does not move. */
export const zonedHour = (date: Date, timeZone: string) =>
	Number(partValue(timeParts(date, timeZone), "hour"));

/** What the clock and the calendar of a zone show at an instant, for text. */
export function wallClock(date: Date, timeZone: string) {
	const parts = textParts(date, timeZone);
	return {
		weekday: partValue(parts, "weekday"),
		month: partValue(parts, "month"),
		day: partValue(parts, "day"),
		year: partValue(parts, "year"),
		time: `${partValue(parts, "hour")}:${partValue(parts, "minute")}`,
	};
}

/** Formats an instant for a datetime-local input without changing its wall time. */
export function toDateTimeLocalValue(date: Date): string {
	return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/** Converts a browser-local datetime input value into a portable UTC instant. */
export function localDateTimeToIso(value: string): string {
	return new Date(value).toISOString();
}

/** Broker columns explicitly named UTC may omit the otherwise required suffix. */
export function parseUtcDate(value: string | undefined): string | undefined {
	const trimmed = value?.trim();
	if (!trimmed) return undefined;
	const normalized = /(Z|[+-]\d{2}:?\d{2})$/.test(trimmed)
		? trimmed
		: `${trimmed.replace(" ", "T")}Z`;
	const parsed = new Date(normalized);
	return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}
