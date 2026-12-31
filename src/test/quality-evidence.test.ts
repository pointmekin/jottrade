import { describe, expect, it } from "vitest";
import { ChangeStatus } from "../../scripts/quality/changes";
import { hasEvidence, uiFiles } from "../../scripts/quality/evidence";

const modified = (path: string) => ({ status: ChangeStatus.Modified, path });

describe("the files that need pictures", () => {
	it.each([
		"src/components/home/today-row.tsx",
		"src/routes/_authenticated/home.tsx",
		"src/styles.css",
	])("includes %s", (path) => {
		expect(uiFiles([modified(path)])).toEqual([path]);
	});

	it.each([
		"src/routes/api/health.ts",
		"src/lib/trade.ts",
		"src/test/app-sidebar.test.tsx",
		"docs/feature-map.md",
	])("leaves out %s", (path) => {
		expect(uiFiles([modified(path)])).toEqual([]);
	});

	it("leaves out a file that was deleted", () => {
		const path = "src/components/old.tsx";
		expect(uiFiles([{ status: ChangeStatus.Deleted, path }])).toEqual([]);
	});
});

describe("the evidence in a description", () => {
	it.each([
		"| home | ![before](https://github.com/o/r/blob/a/b.png?raw=true) | |",
		'<img width="400" src="https://github.com/user-attachments/assets/1">',
		"No visual change: the diff only moves a type.",
		"- No visual change: only the focus order.",
	])("accepts %s", (body) => {
		expect(hasEvidence(body)).toBe(true);
	});

	it.each([
		["an empty description", ""],
		["a sentence", "I looked at it at 1280 px and 375 px."],
		["a path on a computer", "![after](/tmp/after.png)"],
		["no reason", "No visual change:\n\nMore text"],
		["the template text", "<!-- No visual change: <reason> -->"],
		["a picture in a comment", "<!-- ![a](https://e.com/a.png) -->"],
	])("refuses %s", (_, body) => {
		expect(hasEvidence(body)).toBe(false);
	});
});
