import { describe, expect, it } from "vitest";
import { Route as JournalRoute } from "@/routes/_authenticated/journal";
import { Route as ProfileRoute } from "@/routes/_authenticated/profile";

type Redirect = { options: { to: string; search: unknown; hash?: string } };

function redirectOf(
	route: { options: { beforeLoad?: unknown } },
	search: Record<string, unknown>,
) {
	const beforeLoad = route.options.beforeLoad as (context: object) => void;
	try {
		beforeLoad({ location: { search, hash: "part" } });
	} catch (thrown) {
		const { to, search: next, hash } = (thrown as Redirect).options;
		return { to, search: next, hash };
	}
	throw new Error("The address did not redirect.");
}

describe("old addresses", () => {
	it.each(["funding", "adjustments"])(
		"opens the %s of the active account in Settings",
		(view) => {
			expect(
				redirectOf(JournalRoute, { view, page: 2, symbol: "AAPL" }),
			).toEqual({
				to: "/settings/accounts",
				search: { entries: view },
				hash: undefined,
			});
		},
	);

	it.each([
		{},
		{ view: "all" },
		{ view: "trades", symbol: "AAPL" },
		{ view: 5 },
	])(
		"sends every other journal address to Trades with its search: %o",
		(search) => {
			expect(redirectOf(JournalRoute, search)).toEqual({
				to: "/trades",
				search,
				hash: "part",
			});
		},
	);

	it("sends the profile to Profile and security", () => {
		expect(redirectOf(ProfileRoute, { from: "mail" })).toEqual({
			to: "/settings/security",
			search: { from: "mail" },
			hash: "part",
		});
	});
});
