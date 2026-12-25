import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { MARK_COLORS, tabIconSvg } from "@/lib/brand-mark";

const css = readFileSync("src/styles.css", "utf8");
const [light, dark] = [":root {", ".dark {"].map((selector) => {
	const start = css.indexOf(selector);
	const block = css.slice(start, css.indexOf("}", start));
	const color = (name: string) =>
		new RegExp(`--${name}: (#\\w+);`).exec(block)?.[1];
	return {
		ground: color("background"),
		ink: color("foreground"),
		pen: color("pen"),
	};
});

it("draws the icons in the colours of the themes", () => {
	expect(MARK_COLORS).toEqual({ light, dark });
});

it("has a tab icon that follows its source (run `npm run icons` after a change)", () => {
	expect(readFileSync("public/icons/icon.svg", "utf8")).toBe(
		`${tabIconSvg()}\n`,
	);
});
