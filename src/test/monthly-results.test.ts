import { describe, expect, it } from "vitest";
import { AccountEntryKind } from "@/lib/account-entry";
import type { CashFlow } from "@/lib/analytics";
import { monthNotes, noPercentNotes, returnText } from "@/lib/month-text";
import {
	type MonthAccount,
	monthlyResults,
	NoPercentReason,
	yearRows,
} from "@/lib/monthly-results";
import { TradeStatus } from "@/lib/trade";
import { type DayClock, UTC_DAY } from "@/lib/trading-day";

type Trade = MonthAccount["history"]["trades"][number];

const closed = (
	closedAt: string,
	netPnl: number,
	patch: Partial<Trade> = {},
): Trade => ({
	status: TradeStatus.Closed,
	entryDate: new Date(closedAt),
	exitDate: new Date(closedAt),
	netPnl,
	hasResult: true,
	...patch,
});
const flow = (
	day: string,
	amount: number,
	kind: string = AccountEntryKind.Deposit,
): CashFlow => ({ occurredAt: new Date(`${day}T12:00:00Z`), amount, kind });
const account = (
	trades: Trade[],
	cashFlows: CashFlow[] = [],
	clock: DayClock = UTC_DAY,
	matching?: Trade[],
): MonthAccount => ({ history: { trades, cashFlows }, matching, clock });
const DEPOSIT = flow("2026-01-10", 1000);

describe("the percent of a month", () => {
	it("divides the result by the balance at the start of the month", () => {
		const months = monthlyResults([
			account(
				[
					closed("2026-02-03T10:00:00Z", 100),
					closed("2026-03-03T10:00:00Z", 110),
				],
				[DEPOSIT],
			),
		]);
		expect(months).toMatchObject([
			{ month: "2026-02", amount: 100, startBalance: 1000, percent: 10 },
			{ month: "2026-03", amount: 110, startBalance: 1100, percent: 10 },
		]);
		const [year] = yearRows(months);
		expect(year.amount).toBe(210);
		expect(year.percent).toBeCloseTo(21, 10);
	});

	it("does not count a deposit or a withdrawal of the month, and the next month starts with it", () => {
		const months = monthlyResults([
			account(
				[
					closed("2026-02-20T10:00:00Z", 50),
					closed("2026-03-03T10:00:00Z", 100),
				],
				[
					DEPOSIT,
					flow("2026-02-02", 1450),
					flow("2026-02-25", -500, AccountEntryKind.Withdrawal),
				],
			),
		]);
		expect(months).toMatchObject([
			{ amount: 50, startBalance: 1000, percent: 5, netDeposits: 950 },
			{ amount: 100, startBalance: 2000, percent: 5, netDeposits: 0 },
		]);
	});

	it.each([
		{
			name: "the first deposit comes in the month",
			flows: [flow("2026-02-02", 1000)],
			earlier: [],
			reason: NoPercentReason.StartedInMonth,
			startBalance: 0,
		},
		{
			name: "no deposit is recorded",
			flows: [],
			earlier: [closed("2026-01-03T10:00:00Z", 300)],
			reason: NoPercentReason.NoDeposit,
			startBalance: null,
		},
		{
			name: "all the money left before the month",
			flows: [DEPOSIT, flow("2026-01-20", -1000, AccountEntryKind.Withdrawal)],
			earlier: [],
			reason: NoPercentReason.NoBalance,
			startBalance: 0,
		},
	])(
		"gives the amount and the reason when $name",
		({ flows, earlier, reason, startBalance }) => {
			const months = monthlyResults([
				account([...earlier, closed("2026-02-20T10:00:00Z", 50)], flows),
			]);
			expect(months.at(-1)).toMatchObject({
				month: "2026-02",
				amount: 50,
				percent: null,
				noPercent: reason,
				startBalance,
			});
			expect(yearRows(months)[0].percent).toBeNull();
			expect(noPercentNotes(months).join(" ")).toContain("Feb 2026");
		},
	);

	it("keeps the balance of the whole account under a filter", () => {
		const own = closed("2026-02-03T10:00:00Z", 20);
		const others = [
			closed("2026-01-20T10:00:00Z", 1000),
			closed("2026-02-04T10:00:00Z", 500),
		];
		expect(
			monthlyResults([account([...others, own], [DEPOSIT], UTC_DAY, [own])]),
		).toMatchObject([{ month: "2026-02", amount: 20, percent: 1 }]);
	});

	it("counts an adjustment in the balance and not in the result", () => {
		const [month] = monthlyResults([
			account(
				[closed("2026-02-03T10:00:00Z", 90)],
				[
					DEPOSIT,
					flow("2026-01-20", -100, AccountEntryKind.Adjustment),
					flow("2026-02-20", -40, AccountEntryKind.Adjustment),
				],
			),
		]);
		expect(month).toMatchObject({ amount: 90, percent: 10, netDeposits: 0 });
	});
});

describe("which month", () => {
	const late = closed("2026-03-01T03:00:00Z", 10);
	it.each([
		[UTC_DAY, "2026-03"],
		[{ timeZone: "America/New_York", dayEndsAt: 0 }, "2026-02"],
		[{ timeZone: "UTC", dayEndsAt: 5 }, "2026-02"],
	])("follows the trading day %o", (clock, month) => {
		expect(monthlyResults([account([late], [], clock)])[0].month).toBe(month);
	});

	it("has no entry for a month without a result, also between two others", () => {
		const months = monthlyResults([
			account([
				closed("2026-01-03T10:00:00Z", 10),
				closed("2026-03-03T10:00:00Z", 0),
				closed("2026-04-03T10:00:00Z", 5, {
					status: TradeStatus.Open,
					exitDate: null,
				}),
			]),
		]);
		const [year] = yearRows(months);
		expect(year.months.map((month) => month?.amount ?? null)).toEqual([
			10,
			null,
			0,
			...Array(9).fill(null),
		]);
	});

	it("counts a partial exit in its own month, and says that no trade closed", () => {
		const months = monthlyResults([
			account([
				closed("2026-02-10T10:00:00Z", 100, {
					realizations: [
						{ at: new Date("2026-01-20T10:00:00Z"), amount: 40 },
						{ at: new Date("2026-02-10T10:00:00Z"), amount: 60 },
					],
				}),
			]),
		]);
		expect(months).toMatchObject([
			{ month: "2026-01", amount: 40, closedTrades: 0 },
			{ month: "2026-02", amount: 60, closedTrades: 1 },
		]);
		const notes = monthNotes(months, false).join(" ");
		expect(notes).toContain("No trade closed in Jan 2026");
		expect(notes).toContain("exits in more than one month");
	});

	it("says that Trades leaves out a partial exit of a position that is still open", () => {
		const months = monthlyResults([
			account([
				closed("2026-03-03T10:00:00Z", 100),
				closed("2026-03-04T10:00:00Z", 0, {
					status: TradeStatus.Open,
					exitDate: null,
					realizations: [{ at: new Date("2026-03-10T10:00:00Z"), amount: 50 }],
				}),
			]),
		]);
		expect(months).toMatchObject([{ amount: 150, closedTrades: 1 }]);
		expect(monthNotes(months, false).join(" ")).toContain("still open");
	});

	it("never shows zero for a closed trade without a result", () => {
		const unknown = (day: string) =>
			closed(`${day}T10:00:00Z`, 0, { hasResult: false });
		const months = monthlyResults([
			account(
				[
					unknown("2026-02-03"),
					unknown("2026-03-03"),
					closed("2026-03-04T10:00:00Z", 30),
					closed("2026-04-04T10:00:00Z", 30),
				],
				[DEPOSIT],
			),
		]);
		expect(months).toMatchObject([
			{ amount: null, percent: null, noPercent: NoPercentReason.NoResult },
			{
				amount: 30,
				percent: null,
				noPercent: NoPercentReason.NoResult,
				withoutResult: 1,
			},
			// The balance of April misses a result, so its percent would be a guess.
			{
				amount: 30,
				percent: null,
				noPercent: NoPercentReason.NoResult,
				startBalance: null,
			},
		]);
		expect(monthNotes(months, false)).toContain(
			"2 closed trades without a result are not in Feb 2026 and Mar 2026.",
		);
	});
});

describe("several accounts", () => {
	const funded = (amount: number, balance: number) =>
		account(
			[closed("2026-02-03T10:00:00Z", amount)],
			[flow("2026-01-10", balance)],
		);

	it("divides the sum of the results by the sum of the balances", () => {
		expect(monthlyResults([funded(100, 1000), funded(50, 4000)])).toMatchObject(
			[{ amount: 150, startBalance: 5000, percent: 3 }],
		);
	});

	it("counts the balance of an account that does not trade in the month", () => {
		const idle = account([], [flow("2026-01-10", 1000)]);
		expect(monthlyResults([funded(100, 1000), idle])[0].percent).toBe(5);
	});

	it("ignores an account that has nothing yet", () => {
		const later = account(
			[closed("2026-05-03T10:00:00Z", 5)],
			[flow("2026-05-01", 100)],
		);
		const months = monthlyResults([funded(100, 1000), later]);
		expect(months[0].percent).toBe(10);
		expect(months[1].noPercent).toBe(NoPercentReason.StartedInMonth);
	});

	it("gives no percent when one balance is not known", () => {
		const unknown = account([closed("2026-01-03T10:00:00Z", 5)]);
		const months = monthlyResults([funded(100, 1000), unknown]);
		expect(months.at(-1)).toMatchObject({
			amount: 100,
			percent: null,
			noPercent: NoPercentReason.NoDeposit,
			startBalance: null,
		});
	});
});

describe("the year", () => {
	it("has no percent after a month that lost the whole balance", () => {
		const months = monthlyResults([
			account(
				[
					closed("2026-02-03T10:00:00Z", -1000),
					closed("2026-04-03T10:00:00Z", 10),
				],
				[DEPOSIT, flow("2026-03-10", 100)],
			),
		]);
		expect(months.map(({ percent }) => percent)).toEqual([-100, 10]);
		expect(yearRows(months)[0]).toMatchObject({ amount: -990, percent: null });
	});

	it("puts the newest year first and leaves out a year without a result", () => {
		const rows = yearRows(
			monthlyResults([
				account([
					closed("2024-02-29T10:00:00Z", 30),
					closed("2026-01-05T10:00:00Z", 1),
				]),
			]),
		);
		expect(rows.map(({ year }) => year)).toEqual(["2026", "2024"]);
	});
});

it.each([
	[3.14, "+3.1%"],
	[-3.14, "-3.1%"],
	[-0.04, "0.0%"],
	[999.96, "+1,000.0%"],
	[1234.5, "+1,235%"],
])("writes %d as %s", (value, text) => {
	expect(returnText(value)).toBe(text);
});
