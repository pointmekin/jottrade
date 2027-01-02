import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/styles.css", "utf8");

function readTheme(selector: string) {
	const start = css.indexOf(selector);
	const block = css.slice(start, css.indexOf("}", start));
	return (name: string) => {
		const color = new RegExp(`--${name}: (#\\w{6});`).exec(block)?.[1];
		if (!color) throw new Error(`${selector} has no --${name}`);
		return color;
	};
}

function luminance(hex: string) {
	const [red, green, blue] = [1, 3, 5].map((start) => {
		const channel = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
		return channel <= 0.03928
			? channel / 12.92
			: ((channel + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(first: string, second: string) {
	const [dark, light] = [luminance(first), luminance(second)].sort(
		(a, b) => a - b,
	);
	return (light + 0.05) / (dark + 0.05);
}

const TEXT = [
	"foreground",
	"muted-foreground",
	"faint",
	"pen",
	"success",
	"destructive",
	"warning",
];
const SURFACES = [
	"background",
	"card",
	"popover",
	"side",
	"secondary",
	"field",
];
const WASHES = [
	["pen", "pen-wash"],
	["success", "success-wash"],
	["destructive", "destructive-wash"],
	["warning", "warning-wash"],
];

describe.each([
	["light", ":root {"],
	["dark", ".dark {"],
])("the colours of the %s theme", (_name, selector) => {
	const color = readTheme(selector);

	it.each(
		TEXT.flatMap((text) => SURFACES.map((surface) => [text, surface])).concat(
			WASHES,
		),
	)("keeps %s readable on %s", (text, surface) => {
		expect(contrast(color(text), color(surface))).toBeGreaterThanOrEqual(4.5);
	});

	it("shows a panel on the page without a border", () => {
		expect(contrast(color("card"), color("background"))).toBeGreaterThanOrEqual(
			1.08,
		);
	});

	it.each(["background", "card", "popover", "side"])(
		"shows a field on %s",
		(surface) => {
			expect(contrast(color("field"), color(surface))).toBeGreaterThanOrEqual(
				1.08,
			);
		},
	);
});
