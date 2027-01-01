import { describe, expect, it } from "vitest";
import { AccountKind } from "@/lib/account";
import {
	accountGroup,
	chosenGroup,
	countedText,
	groupBalance,
	groupClock,
	groupCurrencies,
	groupWeekStart,
	hasSeveralClocks,
	leftOutText,
} from "@/lib/account-group";
import { toScopeQuery } from "@/lib/journal-search";
import { PeriodPreset, periodDays } from "@/lib/period";

const account = (id: number, name: string, extra = {}) => ({
	id,
	name,
	kind: AccountKind.Real as AccountKind,
	currency: "USD",
	balance: id * 100,
	isSample: false,
	archivedAt: null,
	tradeCount: 1,
	reviewTimezone: null as string | null,
	dayEndsAt: 0,
	weekStartsOn: 1,
	...extra,
});
const MAIN = account(1, "Main");
const PROP = account(2, "Prop");
const DEMO = account(3, "Practice", { kind: AccountKind.Demo });
const EURO = account(4, "Euro", { currency: "EUR" });
const ACCOUNTS = [MAIN, PROP, DEMO, EURO];

describe("which accounts count", () => {
	it("counts one currency, without demo, and names the others with the reason", () => {
		const group = accountGroup(ACCOUNTS, "USD", false);
		expect(group.scope).toEqual({ currency: "USD", ids: [1, 2] });
		expect(group.label).toBe("All USD accounts");
		expect(groupBalance(group)).toBe(300);
		expect(countedText(group.accounts)).toBe("Main, Prop");
		expect(leftOutText(group.leftOut)).toBe("Practice (demo), Euro (EUR)");
	});

	it("leaves out an archived account, and names it, or only counts many", () => {
		const old = (id: number) =>
			account(id, `Old ${id}`, { archivedAt: "2026-09-01T00:00:00Z" });
		const few = accountGroup([...ACCOUNTS, old(5)], "USD", true);
		expect(few.scope.ids).toEqual([1, 2, 3]);
		expect(leftOutText(few.leftOut)).toBe("Euro (EUR), Old 5 (archived)");
		const many = accountGroup(
			[MAIN, PROP, old(5), old(6), old(7), old(8)],
			"USD",
			true,
		);
		expect(leftOutText(many.leftOut)).toBe("4 archived accounts");
		expect(groupCurrencies([MAIN, old(5)])).toEqual([]);
	});

	it("counts demo accounts when the trader asks, and marks them", () => {
		const group = accountGroup(ACCOUNTS, "USD", true);
		expect(group.scope.ids).toEqual([1, 2, 3]);
		expect(countedText(group.accounts)).toBe("Main, Prop, Practice (demo)");
	});

	it("never counts two currencies, whatever the choice", () => {
		for (const currency of ["USD", "EUR"])
			for (const withDemo of [true, false])
				expect(
					new Set(
						accountGroup(ACCOUNTS, currency, withDemo).accounts.map(
							(item) => item.currency,
						),
					),
				).toEqual(new Set([currency]));
	});

	it("never counts the sample account, also with demo accounts", () => {
		const sample = account(9, "Sample", {
			kind: AccountKind.Demo,
			isSample: true,
			archivedAt: null,
		});
		const group = accountGroup([MAIN, PROP, DEMO, sample], "USD", true);
		expect(group.scope.ids).toEqual([1, 2, 3]);
		expect(leftOutText(group.leftOut)).toBe("Sample (sample trades)");
		expect(groupCurrencies([MAIN, sample])).toEqual([]);
		// A sample in dollars does not make a list of euro accounts mixed.
		expect(accountGroup([EURO, sample], "EUR", false).label).toBe(
			"All accounts",
		);
	});

	it("is called All accounts when there is one currency", () => {
		expect(accountGroup([MAIN, PROP], "USD", false).label).toBe("All accounts");
	});

	it("needs two accounts of one currency", () => {
		expect(groupCurrencies([MAIN])).toEqual([]);
		expect(groupCurrencies([MAIN, EURO])).toEqual([]);
		expect(groupCurrencies([MAIN, DEMO, EURO])).toEqual(["USD"]);
	});

	it("folds a long list of names", () => {
		const many = Array.from({ length: 12 }, (_, index) =>
			account(index + 1, `A${index + 1}`),
		);
		expect(countedText(many, 3)).toBe("A1, A2, A3 and 9 more");
		expect(countedText(many)).toContain("A12");
	});
});

describe("the chosen group", () => {
	it("follows accounts that come, go and change", () => {
		expect(chosenGroup(ACCOUNTS, undefined, false)).toBeUndefined();
		// The second dollar account was deleted, or changed its currency.
		expect(chosenGroup([MAIN, EURO], "USD", false)).toBeUndefined();
		expect(
			chosenGroup([MAIN, EURO, { ...PROP, currency: "EUR" }], "USD", false)
				?.scope,
		).toEqual({ currency: "EUR", ids: [4, 2] });
	});
});

describe("the day of a group", () => {
	const bangkok = account(5, "Bangkok", {
		reviewTimezone: "Asia/Bangkok",
		dayEndsAt: 5,
	});
	const newYork = account(6, "New York", {
		reviewTimezone: "America/New_York",
		dayEndsAt: 17,
	});

	it("opens on the account whose day started last", () => {
		// 21:30 UTC: 04:30 in Bangkok, still the day before; 16:30 in New York, also the 10th.
		expect(
			groupClock([bangkok, newYork], new Date("2026-12-10T21:30:00Z")),
		).toEqual({ timeZone: "Asia/Bangkok", dayEndsAt: 5 });
		// 22:01 UTC: 17:01 in New York, so its next day started.
		expect(
			groupClock(
				[
					account(7, "B", { reviewTimezone: "Asia/Bangkok", dayEndsAt: 6 }),
					newYork,
				],
				new Date("2026-12-10T22:01:00Z"),
			),
		).toEqual({ timeZone: "America/New_York", dayEndsAt: 17 });
	});

	it("says that days differ only when they can", () => {
		const bangkok = { reviewTimezone: "Asia/Bangkok", dayEndsAt: 5 };
		// Midnight is the midnight of the device, whatever the zone of the account.
		const midnight = { reviewTimezone: "UTC", dayEndsAt: 0 };
		expect(hasSeveralClocks([bangkok, bangkok])).toBe(false);
		expect(
			hasSeveralClocks([midnight, { ...midnight, reviewTimezone: null }]),
		).toBe(false);
		expect(hasSeveralClocks([bangkok, midnight])).toBe(true);
	});

	it("starts the week as all accounts do, else on Monday", () => {
		const sunday = { weekStartsOn: 0 };
		expect(groupWeekStart([sunday, sunday])).toBe(0);
		expect(groupWeekStart([sunday, { weekStartsOn: 6 }])).toBe(1);
	});

	it("sends the period in days, so each account uses its own bounds", () => {
		const clock = { timeZone: "Asia/Bangkok", dayEndsAt: 5 };
		const query = toScopeQuery(
			{
				period: PeriodPreset.Custom,
				dateFrom: "2026-12-01",
				dateTo: "2026-12-10",
			},
			clock,
			{ currency: "USD", ids: [1, 2] },
		);
		expect(query).toMatchObject({
			dateFrom: "2026-12-01",
			dateTo: "2026-12-10",
			dayEndsAt: 0,
		});
		expect(
			periodDays(
				{ preset: PeriodPreset.Last7Days },
				clock,
				new Date("2026-12-10T21:30:00Z"),
			),
		).toEqual({ from: "2026-12-04", to: "2026-12-10" });
	});
});
