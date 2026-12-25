import { wallClock } from "./date";
import { UNAVAILABLE } from "./metric";
import { deviceClock } from "./trading-day";

export const toNumber = (value: string | null | undefined) =>
	value ? Number(value) : null;

/** "Dec 24, 01:00" on the clock of the zone. Without a zone, on the clock of this device. */
export function formatEntryDate(
	value: Date | string | null | undefined,
	timeZone = deviceClock().timeZone,
) {
	if (!value) return UNAVAILABLE;
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return "Invalid date";
	const { month, day, time } = wallClock(date, timeZone);
	return `${month} ${day.padStart(2, "0")}, ${time}`;
}
