import { describe, expect, it } from "vitest";
import { monthDays, monthWeeks } from "@/lib/calendar-days";
import { nextDayKey, toDayKey } from "@/lib/date";
import { PeriodPreset, resolvePeriod } from "@/lib/period";
import { ReviewKind } from "@/lib/review";
import { reviewPeriod } from "@/lib/review-period";
import {
	type DayClock,
	dayEndExample,
	screenClock,
	tradingDay,
	tradingDayEnd,
	tradingDayStart,
	tradingWeekday,
} from "@/lib/trading-day";

const NEW_YORK = "America/New_York";
const BANGKOK = "Asia/Bangkok";
const HOUR = 3_600_000;
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

const at = (iso: string) => new Date(iso);
const start = (day: string, timeZone: string, dayEndsAt: number) =>
	tradingDayStart(day, { timeZone, dayEndsAt }).toISOString();
const hoursOf = (day: string, clock: DayClock) =>
	(tradingDayEnd(day, clock).getTime() +
		1 -
		tradingDayStart(day, clock).getTime()) /
	HOUR;

function daysFrom(first: string, count: number) {
	const days = [first];
	while (days.length < count) days.push(nextDayKey(days.at(-1) as string));
	return days;
}

describe("which trading day is this", () => {
	// 01:00 on Wednesday 11 March in Bangkok.
	const oneInTheMorning = at("2026-03-10T18:00:00Z");

	it("counts 01:00 on the day before when the day ends at 05:00", () => {
		const clock = { timeZone: BANGKOK, dayEndsAt: 5 };
		expect(tradingDay(oneInTheMorning, clock)).toBe("2026-03-10");
		expect(tradingWeekday(oneInTheMorning, clock)).toBe(2);
	});

	it("counts 01:00 on its own date when the day ends at midnight", () => {
		const clock = { timeZone: BANGKOK, dayEndsAt: 0 };
		expect(tradingDay(oneInTheMorning, clock)).toBe("2026-03-11");
		expect(tradingWeekday(oneInTheMorning, clock)).toBe(3);
	});

	it("starts the next day exactly at the end of the day", () => {
		const clock = { timeZone: BANGKOK, dayEndsAt: 5 };
		expect(tradingDay(at("2026-03-10T21:59:59.999Z"), clock)).toBe(
			"2026-03-10",
		);
		expect(tradingDay(at("2026-03-10T22:00:00.000Z"), clock)).toBe(
			"2026-03-11",
		);
	});

	it("counts the evening on the next day when the day ends at 17:00", () => {
		const clock = { timeZone: NEW_YORK, dayEndsAt: 17 };
		expect(tradingDay(at("2026-03-13T20:59:00Z"), clock)).toBe("2026-03-13");
		expect(tradingDay(at("2026-03-13T21:00:00Z"), clock)).toBe("2026-03-14");
	});

	it("equals the date of the zone at midnight, also for a zone with a half hour", () => {
		for (const timeZone of [NEW_YORK, BANGKOK, "Asia/Kolkata", "UTC"])
			for (let hour = 0; hour < 24 * 14; hour++) {
				const instant = new Date(Date.UTC(2026, 2, 1, hour, 17));
				expect(tradingDay(instant, { timeZone, dayEndsAt: 0 })).toBe(
					toDayKey(instant, timeZone),
				);
			}
	});
});

describe("daylight saving time", () => {
	it("has a day of 23 hours in spring and one of 25 hours in autumn in New York", () => {
		const midnight = { timeZone: NEW_YORK, dayEndsAt: 0 };
		expect(hoursOf("2026-03-08", midnight)).toBe(23);
		expect(hoursOf("2026-11-01", midnight)).toBe(25);
		// At 05:00 the change of the clock is in the trading day before.
		const five = { timeZone: NEW_YORK, dayEndsAt: 5 };
		expect(hoursOf("2026-03-07", five)).toBe(23);
		expect(hoursOf("2026-03-08", five)).toBe(24);
		expect(hoursOf("2026-10-31", five)).toBe(25);
		expect(hoursOf("2026-11-01", five)).toBe(24);
	});

	it("starts at the moment of the skip when the clock has no such hour", () => {
		// 02:00 does not exist on 8 March 2026 in New York.
		expect(start("2026-03-08", NEW_YORK, 2)).toBe("2026-03-08T07:00:00.000Z");
		const clock = { timeZone: NEW_YORK, dayEndsAt: 2 };
		expect(tradingDay(at("2026-03-08T06:59:59.999Z"), clock)).toBe(
			"2026-03-07",
		);
		expect(tradingDay(at("2026-03-08T07:00:00Z"), clock)).toBe("2026-03-08");
	});

	it("starts at the first of two equal hours, and does not go back a day", () => {
		// 01:00 comes twice on 1 November 2026 in New York.
		expect(start("2026-11-01", NEW_YORK, 1)).toBe("2026-11-01T05:00:00.000Z");
		const clock = { timeZone: NEW_YORK, dayEndsAt: 1 };
		expect(tradingDay(at("2026-11-01T04:59:59.999Z"), clock)).toBe(
			"2026-10-31",
		);
		expect(tradingDay(at("2026-11-01T05:30:00Z"), clock)).toBe("2026-11-01");
		expect(tradingDay(at("2026-11-01T06:30:00Z"), clock)).toBe("2026-11-01");
	});

	it("always has 24 hours in Bangkok", () => {
		for (const dayEndsAt of HOURS)
			for (const day of daysFrom("2026-01-01", 365))
				expect(hoursOf(day, { timeZone: BANGKOK, dayEndsAt })).toBe(24);
	});

	// Havana and Azores change at midnight, Lord Howe by half an hour.
	it.each([
		NEW_YORK,
		BANGKOK,
		"UTC",
		"Europe/London",
		"America/Havana",
		"Atlantic/Azores",
		"Australia/Lord_Howe",
	])("drops and repeats no day of a year in %s at any day end", (timeZone) => {
		const days = daysFrom("2026-01-01", 366);
		const wrong: string[] = [];
		for (const dayEndsAt of HOURS) {
			const clock = { timeZone, dayEndsAt };
			for (const [index, day] of days.entries()) {
				const first = tradingDayStart(day, clock);
				const last = tradingDayEnd(day, clock);
				const isWhole =
					tradingDay(first, clock) === day &&
					tradingDay(last, clock) === day &&
					(index === 0 ||
						tradingDay(new Date(first.getTime() - 1), clock) ===
							days[index - 1]);
				if (!isWhole) wrong.push(`${day} at ${dayEndsAt}`);
			}
		}
		expect(wrong).toEqual([]);
	});
});

describe("weeks, months and presets", () => {
	const clock = { timeZone: BANGKOK, dayEndsAt: 5 };
	// 03:00 on Monday 2 March 2026 in Bangkok, so the trading day is Sunday 1 March.
	const now = at("2026-03-01T20:00:00Z");
	const range = (preset: PeriodPreset, instant = now) => {
		const { from, to } = resolvePeriod({ preset }, clock, instant);
		return [from?.toISOString(), to?.toISOString()];
	};

	it("ends each preset with the trading day of now", () => {
		const end = "2026-03-01T21:59:59.999Z";
		expect(range(PeriodPreset.Last7Days)).toEqual([
			"2026-02-22T22:00:00.000Z",
			end,
		]);
		expect(range(PeriodPreset.ThisMonth)).toEqual([
			"2026-02-28T22:00:00.000Z",
			end,
		]);
	});

	it("keeps the old month until its last trading day ends", () => {
		const beforeFive = at("2026-02-28T21:00:00Z");
		expect(range(PeriodPreset.ThisMonth, beforeFive)).toEqual([
			"2026-01-31T22:00:00.000Z",
			"2026-02-28T21:59:59.999Z",
		]);
		const newYear = at("2025-12-31T21:00:00Z");
		expect(range(PeriodPreset.YearToDate, newYear)).toEqual([
			"2024-12-31T22:00:00.000Z",
			"2025-12-31T21:59:59.999Z",
		]);
	});

	it("puts a trade at 01:00 on Monday in the week before", () => {
		const day = tradingDay(at("2026-03-08T18:00:00Z"), clock);
		expect(day).toBe("2026-03-08");
		expect(reviewPeriod(day, ReviewKind.Weekly, 1)).toEqual({
			periodStart: "2026-03-02",
			periodEndExclusive: "2026-03-09",
		});
	});

	it("covers a month with weeks that touch, across a change of the clock", () => {
		const zone = { timeZone: NEW_YORK, dayEndsAt: 17 };
		for (const month of [3, 11]) {
			const days = monthDays(2026, month);
			const inWeeks = monthWeeks(2026, month, 1, [1, 2, 3, 4, 5, 6, 0]).flatMap(
				(week) => week.days,
			);
			expect(inWeeks).toEqual(days);
			for (const [index, day] of days.entries())
				if (index)
					expect(tradingDayStart(day, zone).getTime()).toBe(
						tradingDayEnd(days[index - 1], zone).getTime() + 1,
					);
		}
	});
});

describe("the day of a screen", () => {
	const device = Intl.DateTimeFormat().resolvedOptions().timeZone;

	it("is the day of the device with the default", () => {
		const midnight = { timeZone: device, dayEndsAt: 0 };
		expect(screenClock(undefined)).toEqual(midnight);
		expect(screenClock({ reviewTimezone: null, dayEndsAt: 0 })).toEqual(
			midnight,
		);
		expect(
			screenClock({ reviewTimezone: "Pacific/Auckland", dayEndsAt: 0 }),
		).toEqual(midnight);
	});

	it("is the day of the account with another hour", () => {
		expect(
			screenClock({ reviewTimezone: "Pacific/Auckland", dayEndsAt: 5 }),
		).toEqual({ timeZone: "Pacific/Auckland", dayEndsAt: 5 });
	});
});

describe("the example of the setting", () => {
	it.each([
		[
			5,
			"A trade at 01:00 on Wednesday, Mar 11 counts on Tuesday, Mar 10.",
			"2026-03-10T18:00:00Z",
			"2026-03-10",
		],
		[
			1,
			"A trade at 00:30 on Wednesday, Mar 11 counts on Tuesday, Mar 10.",
			"2026-03-10T17:30:00Z",
			"2026-03-10",
		],
		[
			17,
			"A trade at 18:00 on Tuesday, Mar 10 counts on Wednesday, Mar 11.",
			"2026-03-10T11:00:00Z",
			"2026-03-11",
		],
		[
			23,
			"A trade at 23:30 on Tuesday, Mar 10 counts on Wednesday, Mar 11.",
			"2026-03-10T16:30:00Z",
			"2026-03-11",
		],
	])("tells the truth for %i", (dayEndsAt, text, instant, day) => {
		expect(dayEndExample(dayEndsAt, "2026-03-10")).toBe(text);
		expect(tradingDay(at(instant), { timeZone: BANGKOK, dayEndsAt })).toBe(day);
	});
});
