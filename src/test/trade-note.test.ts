import { describe, expect, it } from "vitest";
import { joinNote, splitNote, traderNote } from "@/lib/trade-note";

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

describe("splitNote", () => {
	it.each([
		["Ticket: 7 | Reason: user", "Ticket 7, closed by you", ""],
		[
			"Ticket: 7 | Reason: Stop out\n\nToo big",
			"Ticket 7, closed by a stop out",
			"Too big",
		],
		["Ticket: 7 | Reason: N/A", "Ticket 7", ""],
		["Ticket: 7 | Reason: vtp", "Ticket 7, reason: vtp", ""],
		["My words", null, "My words"],
	])("%j has the source %j and the words %j", (notes, source, words) => {
		expect(splitNote(notes)).toMatchObject({ source, words });
	});

	it("keeps the text of the import when the trader writes and empties the note", () => {
		const stored = "Ticket: 7 | Reason: user";
		const { importText } = splitNote(stored);
		const written = joinNote(importText, "Too early");
		expect(written).toBe(`${stored}\n\nToo early`);
		expect(splitNote(written).words).toBe("Too early");
		expect(joinNote(importText, "")).toBe(stored);
		expect(joinNote("", "Too early")).toBe("Too early");
	});
});
