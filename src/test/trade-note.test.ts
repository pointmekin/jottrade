import { describe, expect, it } from "vitest";
import { traderNote } from "@/lib/trade-note";

describe("traderNote", () => {
	it.each([
		["Ticket: 2285910924 | Reason: user", null],
		["Ticket: 1 | Reason: N/A", null],
		["Ticket: 1 | Reason: Stop out", null],
		["Ticket: 1 | Reason: tp\nLong wait", "Long wait"],
		["Ticket: 1 | Reason: tp Long wait", "Long wait"],
		["  Ticket: my own words ", "Ticket: my own words"],
		["", null],
		[null, null],
	])("%j shows %j", (notes, shown) => {
		expect(traderNote(notes)).toBe(shown);
	});
});
