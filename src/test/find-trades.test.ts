import { describe, expect, it } from "vitest";
import { findContext, findWords } from "@/lib/find-trades";

describe("findWords", () => {
	it("splits on spaces, ignores case and drops repeats", () => {
		expect(findWords("  XAU  London xau ")).toEqual(["xau", "london"]);
	});
});

describe("findContext", () => {
	it("shows the note where it matches, also in Thai", () => {
		expect(findContext("Waited for London.", null, ["london"])).toEqual({
			text: "Waited for London.",
			isNote: true,
			isMatch: true,
		});
		expect(
			findContext("เข้าเร็วไป รอแท่งเทียนปิด", null, ["แท่งเทียน"]),
		).toMatchObject({ isNote: true, isMatch: true });
	});

	it("cuts a long note just before the match", () => {
		const note = `${"word ".repeat(60)}London sweep`;
		const text = findContext(note, null, ["london"])?.text ?? "";
		expect(text.startsWith("…")).toBe(true);
		expect(text.indexOf("London")).toBeLessThan(20);
	});

	it("never starts a cut note with a Thai mark that lost its consonant", () => {
		for (let lead = 30; lead < 40; lead++) {
			const note = `${"ที่นี่".repeat(lead)}london`;
			const text = findContext(note, null, ["london"])?.text ?? "";
			expect(text.charAt(1)).not.toMatch(/\p{M}/u);
		}
	});

	it("shows the strategy when only that matches, else the start of the note", () => {
		expect(findContext("Calm day", "Breakout", ["break"])).toEqual({
			text: "Breakout",
			isNote: false,
			isMatch: true,
		});
		expect(findContext("Calm day", "Breakout", ["xau"])).toEqual({
			text: "Calm day",
			isNote: true,
			isMatch: false,
		});
		expect(findContext(null, null, ["xau"])).toBeNull();
	});
});
