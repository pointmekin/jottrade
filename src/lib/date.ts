const DATE_LOCALE = "en-US-u-ca-gregory-nu-latn";

function pad2(value: number): string {
	return String(value).padStart(2, "0");
}

function partValue(parts: Intl.DateTimeFormatPart[], type: string): string {
	return parts.find((part) => part.type === type)?.value ?? "";
}

export function isValidTimeZone(timeZone: string): boolean {
	try {
		new Intl.DateTimeFormat(DATE_LOCALE, { timeZone });
		return true;
	} catch {
		return false;
	}
}

/** Returns the civil YYYY-MM-DD containing an instant in an IANA timezone. */
export function toDayKey(date: Date, timeZone = "UTC"): string {
	const parts = new Intl.DateTimeFormat(DATE_LOCALE, {
		timeZone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(date);
	// `Intl` does not pad the year, and day keys sort and parse only with four digits.
	const year = partValue(parts, "year").padStart(4, "0");
	return `${year}-${partValue(parts, "month")}-${partValue(parts, "day")}`;
}

function zoneOffsetMs(date: Date, timeZone: string): number {
	const parts = new Intl.DateTimeFormat(DATE_LOCALE, {
		timeZone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
		hourCycle: "h23",
	}).formatToParts(date);
	const wallTime = Date.UTC(
		Number(partValue(parts, "year")),
		Number(partValue(parts, "month")) - 1,
		Number(partValue(parts, "day")),
		Number(partValue(parts, "hour")),
		Number(partValue(parts, "minute")),
		Number(partValue(parts, "second")),
	);
	return wallTime - Math.floor(date.getTime() / 1000) * 1000;
}

/** Returns the instant of midnight at the start of a civil day in an IANA timezone. */
export function zonedDayStart(day: string, timeZone: string): Date {
	const midnightUtc = Date.parse(`${day}T00:00:00Z`);
	let start = midnightUtc - zoneOffsetMs(new Date(midnightUtc), timeZone);
	start = midnightUtc - zoneOffsetMs(new Date(start), timeZone);
	return new Date(start);
}

/** The first and the last instant of civil days, as ISO strings for a period link or a scope. */
export function zonedDayBounds(
	fromDay: string,
	toDayExclusive: string,
	timeZone: string,
) {
	return {
		dateFrom: zonedDayStart(fromDay, timeZone).toISOString(),
		dateTo: new Date(
			zonedDayStart(toDayExclusive, timeZone).getTime() - 1,
		).toISOString(),
	};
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

export function zonedDayOfWeek(date: Date, timeZone: string): number {
	return new Date(`${toDayKey(date, timeZone)}T00:00:00Z`).getUTCDay();
}

export function zonedHour(date: Date, timeZone: string): number {
	const parts = new Intl.DateTimeFormat(DATE_LOCALE, {
		timeZone,
		hour: "2-digit",
		hourCycle: "h23",
	}).formatToParts(date);
	return Number(partValue(parts, "hour"));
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
