import { describe, expect, it } from "vitest";
import { symbolTexts } from "@/lib/find-trades";
import { EMPTY_REVIEW_FIELDS } from "@/lib/review";
import { reviewText } from "@/lib/review-prompts";
import { mistakeLabel } from "@/lib/trade";

describe("mistakeLabel", () => {
	it.each([
		["Moved Stop Loss", "Moved stop"],
		["moved stop", "Moved stop"],
		["REVENGE TRADING", "Revenge trading"],
		["fomo", "FOMO"],
		["chased entry", "Chased entry"],
		["Late on NFP", "Late on NFP"],
	])("names %s", (stored, name) => {
		expect(mistakeLabel(stored)).toBe(name);
	});
});

it("looks for XAU when the trader types gold", () => {
	expect(symbolTexts(" Gold ")).toContain("xau");
	expect(symbolTexts("golden")).toEqual(["golden"]);
});

it("writes a review as prompts and answers, without the empty ones", () => {
	expect(
		reviewText({ ...EMPTY_REVIEW_FIELDS, intent: "Two trades", notes: "Slow" }),
	).toBe("What was the plan?\nTwo trades\n\nNotes\nSlow");
	expect(reviewText(EMPTY_REVIEW_FIELDS)).toBe("");
});
