import { describe, expect, it } from "vitest";
import {
	noteSignOut,
	returnPath,
	returnPathOf,
	returnSearchSchema,
} from "@/lib/return-path";

describe("returnPath", () => {
	it.each([
		"/trades",
		"/trades/12?symbol=GBPUSD&page=2#fills",
		"/settings/accounts?entries=funding",
		"/trades?next=https://evil.test",
	])("keeps %s", (path) => {
		expect(returnPath(path)).toBe(path);
	});

	it.each([
		"https://evil.test/trades",
		"//evil.test",
		"/\\evil.test",
		"\\\\evil.test",
		"/\t/evil.test",
		"/\n/evil.test",
		"/.//evil.test",
		"%2F%2Fevil.test",
		"/%2Fevil.test",
		"/%5Cevil.test",
		"/trades/..//evil.test",
		"javascript:alert(1)",
		"trades",
		"",
		undefined,
		12,
	])("refuses %j", (value) => {
		expect(returnPath(value)).toBeUndefined();
	});

	it.each([
		"/",
		"/sign-in",
		"/sign-in?next=/trades",
		"/two-factor",
		"/%73ign-in",
		"/SIGN-IN",
		"/%",
		"/api/auth/x",
	])("has no page to return to in %s", (path) => {
		expect(returnPath(path)).toBeUndefined();
	});

	it("gives no page to the next person after a sign-out", () => {
		noteSignOut(true);
		expect(returnPathOf("/trades/12")).toBeUndefined();
		noteSignOut(false);
		expect(returnPathOf("/trades/12")).toBe("/trades/12");
	});

	it("drops a bad address from the search", () => {
		expect(
			returnSearchSchema.parse({ next: "//evil.test" }).next,
		).toBeUndefined();
		expect(
			returnSearchSchema.parse({ next: ["/trades"] }).next,
		).toBeUndefined();
		expect(returnSearchSchema.parse({ next: "/trades" }).next).toBe("/trades");
	});
});
