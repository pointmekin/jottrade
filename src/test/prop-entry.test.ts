import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	entryDayText,
	isPropAccount,
	PropEntryKind,
	propEntrySchema,
	propTotals,
	returnText,
} from "@/lib/prop-entry";

const entry = (kind: PropEntryKind, amount: number, currency = "USD") => ({
	kind,
	amount,
	currency,
});
const FIELDS = {
	kind: PropEntryKind.Payout,
	amount: 10,
	currency: "usd",
	occurredOn: "2026-08-07",
};
const schema = propEntrySchema(() => "2026-08-07");
const messageOf = (change: object) =>
	schema.safeParse({ ...FIELDS, ...change }).error?.issues[0].message;

describe("propTotals", () => {
	it("counts three kinds as paid and two as received", () => {
		expect(
			propTotals([
				entry(PropEntryKind.ChallengeFee, 300),
				entry(PropEntryKind.Reset, 99.1),
				entry(PropEntryKind.OtherFee, 0.9),
				entry(PropEntryKind.Refund, 300),
				entry(PropEntryKind.Payout, 500),
			]),
		).toEqual([
			{
				currency: "USD",
				paid: 400,
				received: 800,
				net: 400,
				returnOnPaid: 1,
			},
		]);
	});

	it("never adds two currencies", () => {
		const totals = propTotals([
			entry(PropEntryKind.ChallengeFee, 100),
			entry(PropEntryKind.ChallengeFee, 70, "EUR"),
			entry(PropEntryKind.Payout, 35, "EUR"),
		]);
		expect(totals).toMatchObject([
			{ currency: "EUR", paid: 70, received: 35, net: -35, returnOnPaid: -0.5 },
			{ currency: "USD", paid: 100, received: 0, net: -100, returnOnPaid: -1 },
		]);
	});

	it("has no return when nothing was paid in that currency", () => {
		const [total] = propTotals([entry(PropEntryKind.Payout, 500)]);
		expect(total).toMatchObject({ paid: 0, net: 500, returnOnPaid: null });
		expect(returnText(total.returnOnPaid)).toBe("Not available");
		expect(returnText(0)).toBe("0.0%");
		expect(returnText(-0.00001)).toBe("0.0%");
		expect(returnText(12.345)).toBe("+1,234.5%");
		expect(propTotals([])).toEqual([]);
	});

	it("keeps the cents", () => {
		const cents = Array.from({ length: 10 }, () =>
			entry(PropEntryKind.Reset, 0.1),
		);
		expect(propTotals(cents)[0]).toMatchObject({ paid: 1, net: -1 });
	});
});

describe("propEntrySchema", () => {
	it("takes today and makes the currency a code", () => {
		expect(schema.parse(FIELDS)).toEqual({ ...FIELDS, currency: "USD" });
	});

	it.each([
		[{ amount: undefined }, "Enter an amount above zero."],
		[{ amount: Number.NaN }, "Enter an amount above zero."],
		[{ amount: 0 }, "Enter an amount above zero."],
		[{ amount: -5 }, "Enter an amount above zero."],
		[{ amount: 1.005 }, "Enter an amount with two decimals at most."],
		[{ amount: 1e12 }, "Enter a smaller amount."],
		[{ occurredOn: "" }, "Choose the day on which the money moved."],
		[{ occurredOn: "2026-08-08" }, "Choose today or an earlier day."],
		[{ occurredOn: "0026-08-01" }, "Choose a day after 1999."],
	])("refuses %o", (change, message) => {
		expect(messageOf(change)).toBe(message);
	});
});

describe("isPropAccount", () => {
	const none = {
		isSample: false,
		startingBalance: null,
		overallLossLimit: null,
		profitTarget: null,
	};
	it("needs one prop limit, and is never the sample account", () => {
		expect(isPropAccount(none)).toBe(false);
		expect(isPropAccount({ ...none, profitTarget: "100" })).toBe(true);
		expect(
			isPropAccount({ ...none, profitTarget: "100", isSample: true }),
		).toBe(false);
	});
});

it("adds the year only when it is not this year", () => {
	expect(entryDayText("2026-12-13", "2026-12-31")).toBe("Dec 13");
	expect(entryDayText("2025-12-13", "2026-01-02")).toBe("Dec 13, 2025");
});

it("no other code reads the table, so no number can count an entry", () => {
	const readers = readdirSync("src", { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
		.map((entry) => join(entry.parentPath, entry.name))
		.filter((path) => !path.startsWith("src/test/"))
		.filter((path) =>
			/prop_entries|\b(getP|p)ropEntries\b/.test(readFileSync(path, "utf8")),
		);
	expect(readers.sort()).toEqual([
		"src/components/account/delete-account-dialog.tsx",
		"src/db/journal-archive.ts",
		"src/db/prop-schema.ts",
		"src/hooks/use-prop-entries.ts",
		"src/lib/archive.ts",
		"src/server/propEntryActions.ts",
	]);
});
