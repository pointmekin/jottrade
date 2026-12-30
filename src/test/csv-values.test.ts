import { describe, expect, it } from "vitest";
import { DateOrder, DecimalSign } from "@/lib/csv-format";
import {
	provenDecimal,
	provenOrder,
	readAmount,
	readFileTime,
} from "@/lib/csv-values";

const ZONE = "Europe/Berlin";

describe("numbers of a file", () => {
	it.each([
		["1,085", DecimalSign.Comma, "1.085"],
		["1,085", DecimalSign.Point, "1085"],
		["1.085,50", DecimalSign.Comma, "1085.5"],
		["1,085.50", DecimalSign.Point, "1085.5"],
		["(12.50)", DecimalSign.Point, "-12.5"],
		["12.50-", DecimalSign.Point, "-12.5"],
		["$1 200.00", DecimalSign.Point, "1200"],
		["5.00 USD", DecimalSign.Point, "5"],
		["12,50", DecimalSign.Point, null],
		["1.2.3", DecimalSign.Point, null],
		["abc", DecimalSign.Point, null],
	])("reads %s with a %s", (text, sign, value) => {
		const number = readAmount(text, sign);
		expect(number === null ? null : Number(number)).toBe(
			value === null ? null : Number(value),
		);
	});
	it.each([
		["1,085", "either"],
		["0.105", DecimalSign.Point],
		["1,08", DecimalSign.Comma],
		["1,234,567", DecimalSign.Point],
		["1.234,5", DecimalSign.Comma],
		["100", null],
	])("knows what %s proves", (digits, proof) => {
		expect(provenDecimal(digits)).toBe(proof);
	});
});

describe("times of a file", () => {
	it("never reads 03/04/2026 without an order", () => {
		expect(provenOrder("03/04/2026")).toBeNull();
		expect(readFileTime("03/04/2026", "09:00", null, "UTC")).toBeNull();
		const read = (order: DateOrder) =>
			readFileTime("03/04/2026", "09:00", order, "UTC")?.instants;
		expect(read(DateOrder.DayFirst)).toEqual(["2026-04-03T09:00:00.000Z"]);
		expect(read(DateOrder.MonthFirst)).toEqual(["2026-03-04T09:00:00.000Z"]);
	});
	it.each([
		["2026-04-03T09:00:00+02:00", "", "2026-04-03T07:00:00.000Z"],
		["2026.04.03 09:00:00", "", "2026-04-03T07:00:00.000Z"],
		["3 Apr 2026", "9:00 PM", "2026-04-03T19:00:00.000Z"],
		["Apr 3, 2026", "", "2026-04-02T22:00:00.000Z"],
	])("reads %s %s", (date, time, instant) => {
		expect(readFileTime(date, time, null, ZONE)?.instants).toEqual([instant]);
	});
	it.each(["2026-02-30", "2026-13-01", "today"])("refuses %s", (date) => {
		expect(readFileTime(date, "", null, ZONE)).toBeNull();
	});
	it("names a time that the clock skipped, and one that came twice", () => {
		expect(readFileTime("2026-03-29", "02:30", null, ZONE)).toEqual({
			instants: [],
			isSkipped: true,
		});
		expect(readFileTime("2026-10-25", "02:30", null, ZONE)?.instants).toEqual([
			"2026-10-25T00:30:00.000Z",
			"2026-10-25T01:30:00.000Z",
		]);
	});
});
