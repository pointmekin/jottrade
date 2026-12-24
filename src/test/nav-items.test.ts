import { describe, expect, it } from "vitest";
import { navItems, pageItems } from "../lib/nav-items";

describe("navItems", () => {
	it("exports 6 items", () => {
		expect(navItems).toHaveLength(6);
	});

	it("has the correct urls", () => {
		const urls = navItems.map((i) => i.url);
		expect(urls).toEqual([
			"/home",
			"/trades",
			"/calendar",
			"/strategies",
			"/reviews",
			"/settings",
		]);
	});

	it("gives the phone tab bar five pages and leaves Settings to the account menu", () => {
		expect(pageItems.map((item) => item.title)).toEqual([
			"Home",
			"Trades",
			"Calendar",
			"Strategies",
			"Reviews",
		]);
	});

	it("has title and icon on every item", () => {
		for (const item of navItems) {
			expect(item.title.length).toBeGreaterThan(0);
			expect(item.icon).toBeDefined();
			expect(item.icon).not.toBeNull();
		}
	});
});
