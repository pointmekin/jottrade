import { z } from "zod";
import { isNamedTimeZone, zonedMinute, zoneOffsetMs } from "./date";

/** One session of the trader, on the clock of its own time zone. An end before the start is on the next day. */
export type SessionWindow = {
	/** Stays the same when the trader renames the session, so a link and a saved view still open it. */
	key: string;
	name: string;
	/** "08:00". The window includes its start and excludes its end. */
	startsAt: string;
	endsAt: string;
	timeZone: string;
};

/** The group of each trade outside every session. */
export const OTHER_SESSION = { key: "OTHER", name: "Other" };

export const DefaultSession = {
	Asia: "ASIA",
	London: "LONDON",
	NewYork: "NEW_YORK",
} as const;

/**
 * London ends when New York opens in the weeks when only one of them has changed
 * its clock, so no two of them share a minute on any day of the year.
 */
export const DEFAULT_SESSIONS: SessionWindow[] = [
	{
		key: DefaultSession.Asia,
		name: "Asia",
		startsAt: "09:00",
		endsAt: "16:00",
		timeZone: "Asia/Tokyo",
	},
	{
		key: DefaultSession.London,
		name: "London",
		startsAt: "08:00",
		endsAt: "12:00",
		timeZone: "Europe/London",
	},
	{
		key: DefaultSession.NewYork,
		name: "New York",
		startsAt: "08:00",
		endsAt: "17:00",
		timeZone: "America/New_York",
	},
];

/** The cities that traders name their hours after. */
export const MARKET_ZONES = [
	{ timeZone: "Australia/Sydney", label: "Sydney" },
	{ timeZone: "Asia/Tokyo", label: "Tokyo" },
	{ timeZone: "Asia/Hong_Kong", label: "Hong Kong" },
	{ timeZone: "Asia/Singapore", label: "Singapore" },
	{ timeZone: "Europe/Berlin", label: "Frankfurt" },
	{ timeZone: "Europe/London", label: "London" },
	{ timeZone: "America/New_York", label: "New York" },
	{ timeZone: "America/Chicago", label: "Chicago" },
	{ timeZone: "UTC", label: "UTC" },
];

/** "New York", or the city of a zone that is not in the list. */
export const zoneLabel = (timeZone: string) =>
	MARKET_ZONES.find((zone) => zone.timeZone === timeZone)?.label ??
	timeZone.split("/").at(-1)?.replaceAll("_", " ") ??
	timeZone;

const HOUR = 60;
const DAY = 24 * HOUR;

const minuteOf = (time: string) => {
	const [hours, minutes] = time.split(":").map(Number);
	return hours * HOUR + minutes;
};

const wrapDay = (minute: number) => ((minute % DAY) + DAY) % DAY;

const timeText = (minute: number) =>
	[Math.floor(wrapDay(minute) / HOUR), wrapDay(minute) % HOUR]
		.map((part) => String(part).padStart(2, "0"))
		.join(":");

const isInWindow = (
	{ startsAt, endsAt, timeZone }: SessionWindow,
	at: Date,
) => {
	const from = minuteOf(startsAt);
	const length = wrapDay(minuteOf(endsAt) - from);
	return wrapDay(zonedMinute(at, timeZone) - from) < length;
};

/**
 * The session of an entry. `sessionCondition` in src/db/trade-habit.ts is the same in SQL,
 * and `trading-sessions.integration.test.ts` compares both. The first session wins when two
 * of them share a minute, which a later change of a clock rule can cause.
 */
export const sessionOf = (sessions: SessionWindow[], entryDate: Date) =>
	sessions.find((session) => isInWindow(session, entryDate))?.key ??
	OTHER_SESSION.key;

/** The groups of the trader in their order, and last the trades outside them. */
export const sessionGroups = (
	sessions: SessionWindow[],
): { key: string; name: string; window?: SessionWindow }[] => [
	...sessions.map((window) => ({
		key: window.key,
		name: window.name,
		window,
	})),
	OTHER_SESSION,
];

/** Undefined for a session that the trader removed. */
export const sessionName = (sessions: SessionWindow[], key: string) =>
	sessionGroups(sessions).find((session) => session.key === key)?.name;

const inZone = (timeZone: string) =>
	timeZone === "UTC" ? "UTC" : `in ${zoneLabel(timeZone)}`;

/** "08:00 to 12:00 in London". */
export const windowText = ({
	startsAt,
	endsAt,
	timeZone,
}: Omit<SessionWindow, "key" | "name">) =>
	`${startsAt} to ${endsAt} ${inZone(timeZone)}`;

/** "Asia 09:00 to 16:00 in Tokyo, London 08:00 to 12:00 in London". */
export const sessionsText = (sessions: SessionWindow[]) =>
	sessions
		.map((session) => `${session.name} ${windowText(session)}`)
		.join(", ");

const MINUTE_MS = 60_000;
const DAY_MS = DAY * MINUTE_MS;
const YEAR_DAYS = 366;

/** The next year, one time for each day. Each zone is read one time, because that is slow. */
function nextYear(today: Date) {
	const noon = Math.floor(today.getTime() / DAY_MS) * DAY_MS + DAY_MS / 2;
	const days = Array.from(
		{ length: YEAR_DAYS },
		(_, index) => new Date(noon + index * DAY_MS),
	);
	const offsets = new Map<string, number[]>();
	const offsetsOf = (timeZone: string) => {
		const known = offsets.get(timeZone);
		if (known) return known;
		const read = days.map((day) => zoneOffsetMs(day, timeZone) / MINUTE_MS);
		offsets.set(timeZone, read);
		return read;
	};
	return { days, offsetsOf };
}

type Year = ReturnType<typeof nextYear>;

/** The minutes that two sessions share on one day, on the clock of the first one. */
function sharedMinutes(
	a: SessionWindow,
	b: SessionWindow,
	offsetOf: (timeZone: string) => number,
) {
	const utcStart = ({ startsAt, timeZone }: SessionWindow) =>
		minuteOf(startsAt) - offsetOf(timeZone);
	const lengthOf = ({ startsAt, endsAt }: SessionWindow) =>
		wrapDay(minuteOf(endsAt) - minuteOf(startsAt));
	const bAfterA = wrapDay(utcStart(b) - utcStart(a));
	const aAfterB = wrapDay(-bAfterA);
	const startOfA = minuteOf(a.startsAt);
	if (bAfterA < lengthOf(a)) {
		const from = startOfA + bAfterA;
		const length = Math.min(lengthOf(a) - bAfterA, lengthOf(b));
		return `${timeText(from)} to ${timeText(from + length)}`;
	}
	if (aAfterB >= lengthOf(b)) return null;
	const length = Math.min(lengthOf(b) - aAfterB, lengthOf(a));
	return `${timeText(startOfA)} to ${timeText(startOfA + length)}`;
}

const DAY_NAME = new Intl.DateTimeFormat("en-US", {
	month: "short",
	day: "numeric",
	timeZone: "UTC",
});

/** Two cities can change their clocks in different weeks, so each day of the next year counts. */
function overlapText(
	a: SessionWindow,
	b: SessionWindow,
	{ days, offsetsOf }: Year,
) {
	const overlaps = days
		.map((day, index) => ({
			day,
			shared: sharedMinutes(a, b, (timeZone) => offsetsOf(timeZone)[index]),
		}))
		.filter(({ shared }) => shared !== null);
	if (overlaps.length === 0) return null;
	const [{ day, shared }] = overlaps;
	const both = `${shared} ${inZone(a.timeZone)} is in both`;
	if (overlaps.length === days.length)
		return `${a.name} and ${b.name} overlap: ${both}.`;
	return `${a.name} and ${b.name} overlap in some weeks, because their clocks change on different days. On ${DAY_NAME.format(day)}, ${both}.`;
}

export const SESSION_NAME_LIMIT = 24;
export const SESSION_LIMIT = 10;

const timeSchema = z
	.string()
	.regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a start and an end.");

export const sessionKeySchema = z.string().regex(/^[\w-]{1,40}$/);

const sessionWindowSchema = z
	.object({
		key: sessionKeySchema.refine((key) => key !== OTHER_SESSION.key),
		name: z
			.string()
			.trim()
			.min(1, "Give the session a name.")
			.max(SESSION_NAME_LIMIT, `Use ${SESSION_NAME_LIMIT} characters or fewer.`)
			.refine(
				(name) => name.toLowerCase() !== OTHER_SESSION.name.toLowerCase(),
				"“Other” is the name for trades outside your sessions. Use another name.",
			),
		startsAt: timeSchema,
		endsAt: timeSchema,
		timeZone: z.string().refine(isNamedTimeZone, "Choose a time zone."),
	})
	.refine(({ startsAt, endsAt }) => !startsAt || startsAt !== endsAt, {
		path: ["endsAt"],
		message: "The end must be another time than the start.",
	});

function pairProblem(a: SessionWindow, b: SessionWindow, year: Year) {
	if (a.key === b.key)
		return { field: "key", message: "Two sessions have the same key." };
	if (a.name.toLowerCase() === b.name.toLowerCase())
		return {
			field: "name",
			message: `Another session has the name ${b.name}.`,
		};
	const message = overlapText(a, b, year);
	return message && { message };
}

/** The whole list, because a session can be right only next to the others. */
export const sessionListSchema = z
	.array(sessionWindowSchema)
	.min(1, "Keep one session or more.")
	.max(SESSION_LIMIT, `You can have up to ${SESSION_LIMIT} sessions.`)
	.superRefine((sessions, context) => {
		// Zod comes here also after `max` fails, and the pairs of a very long list take seconds.
		if (sessions.length > SESSION_LIMIT) return;
		const year = nextYear(new Date());
		// Zod comes here also when a session has its own problem. That one is not ready to compare.
		const ready = sessions.map(
			(session) => sessionWindowSchema.safeParse(session).success,
		);
		sessions.forEach((session, index) => {
			if (!ready[index]) return;
			const problem = sessions
				.filter((_, other) => other < index && ready[other])
				.map((earlier) => pairProblem(earlier, session, year))
				.find(Boolean);
			if (!problem) return;
			const { field, message } = problem;
			const path = field ? [index, field] : [index];
			context.addIssue({ code: "custom", path, message });
		});
	});
