import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { zoneOffsetMs } from "@/lib/date";
import {
	DEFAULT_SESSIONS,
	DefaultSession,
	OTHER_SESSION,
	type SessionWindow,
	sessionListSchema,
	sessionName,
	sessionOf,
	windowText,
	zoneLabel,
} from "@/lib/trading-session";

const window = (
	name: string,
	startsAt: string,
	endsAt: string,
	timeZone = "UTC",
): SessionWindow => ({ key: name, name, startsAt, endsAt, timeZone });

const [asia, london, newYork] = DEFAULT_SESSIONS;
const problemOf = (sessions: SessionWindow[]) =>
	sessionListSchema.safeParse(sessions).error?.issues[0]?.message;

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime("2026-01-02T12:00:00Z");
});
afterEach(() => vi.useRealTimers());

describe("the session of an entry", () => {
	it.each([
		// 08:30 in London
		["2026-01-15T08:30:00Z", DefaultSession.London],
		["2026-07-15T07:30:00Z", DefaultSession.London],
		// 08:30 in New York
		["2026-01-15T13:30:00Z", DefaultSession.NewYork],
		["2026-07-15T12:30:00Z", DefaultSession.NewYork],
		// London changes on Mar 29 at 01:00 UTC, and New York on Mar 8 at 07:00 UTC
		["2026-03-27T08:00:00Z", DefaultSession.London],
		["2026-03-27T07:59:00Z", OTHER_SESSION.key],
		["2026-03-30T07:00:00Z", DefaultSession.London],
		["2026-03-30T06:59:00Z", DefaultSession.Asia],
		["2026-03-06T12:59:00Z", OTHER_SESSION.key],
		["2026-03-06T13:00:00Z", DefaultSession.NewYork],
		// Only New York has changed: London ends when New York starts
		["2026-03-16T11:59:00Z", DefaultSession.London],
		["2026-03-16T12:00:00Z", DefaultSession.NewYork],
		["2026-10-26T11:59:00Z", DefaultSession.London],
		["2026-10-26T12:00:00Z", DefaultSession.NewYork],
		["2026-11-02T12:00:00Z", OTHER_SESSION.key],
		["2026-11-02T13:00:00Z", DefaultSession.NewYork],
		["2026-07-15T21:00:00Z", OTHER_SESSION.key],
	])("puts %s in %s", (entry, key) => {
		expect(sessionOf(DEFAULT_SESSIONS, new Date(entry))).toBe(key);
	});

	it("goes past midnight, and includes the start and excludes the end", () => {
		const night = [window("Night", "22:15", "01:45", "Asia/Bangkok")];
		const at = (time: string) =>
			sessionOf(night, new Date(`2026-05-05T${time}:00Z`));
		expect(at("15:14")).toBe(OTHER_SESSION.key);
		expect(at("15:15")).toBe("Night");
		expect(at("17:30")).toBe("Night");
		expect(at("18:44")).toBe("Night");
		expect(at("18:45")).toBe(OTHER_SESSION.key);
	});

	it("gives a shared minute to the first session", () => {
		const both = [
			window("One", "08:00", "10:00"),
			window("Two", "09:00", "12:00"),
		];
		expect(sessionOf(both, new Date("2026-05-05T09:30:00Z"))).toBe("One");
	});
});

describe("a list of sessions", () => {
	it("starts with sessions that share no minute on any day", () => {
		for (const year of [2024, 2026, 2030]) {
			vi.setSystemTime(Date.UTC(year, 0, 1));
			expect(problemOf(DEFAULT_SESSIONS)).toBeUndefined();
		}
	});

	it("accepts sessions that touch, also around midnight", () => {
		expect(
			problemOf([
				window("Evening", "20:00", "00:00"),
				window("Night", "00:00", "04:00"),
				window("Morning", "04:00", "20:00"),
			]),
		).toBeUndefined();
	});

	it("refuses an overlap, and says which minutes", () => {
		expect(problemOf([london, window("Early", "07:30", "08:15")])).toBe(
			"London and Early overlap: 08:00 to 08:15 in London is in both.",
		);
		expect(
			problemOf([
				window("Night", "22:00", "02:00"),
				window("Early", "01:00", "03:00"),
			]),
		).toBe("Night and Early overlap: 01:00 to 02:00 UTC is in both.");
	});

	it("refuses an overlap that exists only in the weeks between two clock changes", () => {
		const longLondon = { ...london, endsAt: "13:00" };
		expect(problemOf([asia, longLondon, newYork])).toBe(
			"London and New York overlap in some weeks, because their clocks change on different days. On Mar 8, 12:00 to 13:00 in London is in both.",
		);
	});

	it.each([
		[[{ ...london, name: " " }], "Give the session a name."],
		[[{ ...london, startsAt: "" }], "Enter a start and an end."],
		[
			[{ ...london, endsAt: "08:00" }],
			"The end must be another time than the start.",
		],
		[[{ ...london, timeZone: "+07:00" }], "Choose a time zone."],
		[
			[london, { ...newYork, name: "london" }],
			"Another session has the name london.",
		],
		[[], "Keep one session or more."],
	])("says what is wrong with %j", (sessions, message) => {
		expect(problemOf(sessions)).toBe(message);
	});

	it("gives one clear message for a session that is not ready, and compares only the others", () => {
		const issuesOf = (sessions: SessionWindow[]) =>
			sessionListSchema
				.safeParse(sessions)
				.error?.issues.map(({ path, message }) => [path.join("."), message]);
		expect(
			issuesOf([london, { ...newYork, startsAt: "", endsAt: "" }]),
		).toEqual([
			["1.startsAt", "Enter a start and an end."],
			["1.endsAt", "Enter a start and an end."],
		]);
		expect(issuesOf([london, { ...newYork, endsAt: "08:00" }])).toEqual([
			["1.endsAt", "The end must be another time than the start."],
		]);
		expect(issuesOf([london, { ...newYork, name: "london" }])).toEqual([
			["1.name", "Another session has the name london."],
		]);
	});

	it("keeps the name and the key of Other for the other trades", () => {
		expect(problemOf([{ ...london, name: "other" }])).toMatch(/^“Other” is/);
		expect(problemOf([{ ...london, key: OTHER_SESSION.key }])).toBeDefined();
	});
});

describe("the words for a session", () => {
	it("uses the city that a trader knows", () => {
		expect(windowText(london)).toBe("08:00 to 12:00 in London");
		expect(windowText(window("A", "08:00", "12:00"))).toBe(
			"08:00 to 12:00 UTC",
		);
		expect(zoneLabel("America/Argentina/Buenos_Aires")).toBe("Buenos Aires");
	});

	it("has no name for a session that is not in the list", () => {
		expect(sessionName([london], DefaultSession.Asia)).toBeUndefined();
		expect(sessionName([london], OTHER_SESSION.key)).toBe("Other");
	});
});

it("has clock changes in different weeks, so the cases above test something", () => {
	const offset = (day: string, zone: string) =>
		zoneOffsetMs(new Date(`${day}T12:00:00Z`), zone) / 3_600_000;
	expect(offset("2026-03-16", "America/New_York")).toBe(-4);
	expect(offset("2026-03-16", "Europe/London")).toBe(0);
});
