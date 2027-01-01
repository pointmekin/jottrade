import { describe, expect, it } from "vitest";
import { accountFormSchema } from "@/components/account/account-form-schema";
import { AccountKind } from "@/lib/account";
import { formatMoney } from "@/lib/currency";
import { FIXED_LIMIT, OverallLimitKind } from "@/lib/overall-limit";
import {
	isLimitInsideBalance,
	type OverallFacts,
	overallAfterTrade,
	overallDetail,
	overallFacts,
	overallRoom,
} from "@/lib/prop-limits";
import { TradeStatus } from "@/lib/trade";
import { BreakevenUnit } from "@/lib/trade-outcome";
import { UTC_DAY } from "@/lib/trading-day";

const facts = (patch: Partial<OverallFacts> = {}): OverallFacts => ({
	startingBalance: 10_000,
	lossLimit: 1_000,
	profitTarget: 800,
	result: -250.5,
	missingCount: 0,
	trail: null,
	...patch,
});
const NOW = new Date("2026-03-03T12:00:00Z");
const DAY = { clock: UTC_DAY, now: NOW };
const NOTHING_OPEN = { count: 0, risk: 0 };

describe("overallFacts", () => {
	const LIMITS = {
		startingBalance: "10000",
		overallLossLimit: "1000",
		profitTarget: null,
		...FIXED_LIMIT,
	};
	const trade = (
		status: string,
		exitISO: string | null,
		netPnl: number | null,
	) => ({
		status,
		entryDate: new Date("2026-03-01T12:00:00Z"),
		exitDate: exitISO ? new Date(exitISO) : null,
		netPnl,
	});

	it("adds the closed trades and the partial exits", () => {
		const partly = {
			...trade(TradeStatus.Open, null, null),
			realizations: [{ at: new Date("2026-03-02T12:00:00Z"), amount: 40.1 }],
		};
		expect(
			overallFacts(
				LIMITS,
				[
					trade(TradeStatus.Closed, "2026-03-02T12:00:00Z", -100.2),
					trade(TradeStatus.Closed, "2026-03-02T12:00:00Z", null),
					trade(TradeStatus.Open, null, null),
					partly,
				],
				DAY,
			),
		).toEqual({
			startingBalance: 10_000,
			lossLimit: 1_000,
			profitTarget: null,
			result: -60.1,
			missingCount: 1,
			trail: null,
		});
	});

	it("agrees with the balance, also with a loss in the future", () => {
		const results = [250, -100.25, -500];
		const found = overallFacts(
			LIMITS,
			[
				trade(TradeStatus.Closed, "2026-03-02T12:00:00Z", 250),
				trade(TradeStatus.Closed, "2026-03-02T13:00:00Z", -100.25),
				trade(TradeStatus.Closed, "2999-01-01T12:00:00Z", -500),
			],
			DAY,
		);
		const balance = results.reduce((total, value) => total + value, 10_000);
		expect(found && overallRoom(found)).toEqual({
			kind: "room",
			room: balance - (10_000 - 1_000),
		});
	});

	it("is null for an account without limits", () => {
		const none = {
			startingBalance: null,
			overallLossLimit: null,
			profitTarget: null,
			...FIXED_LIMIT,
		};
		expect(overallFacts(none, [], DAY)).toBeNull();
	});
});

describe("overallRoom", () => {
	it("is the limit less the loss, and is reached at the limit", () => {
		expect(overallRoom(facts())).toEqual({ kind: "room", room: 749.5 });
		expect(overallRoom(facts({ result: -999.99 }))).toEqual({
			kind: "room",
			room: 0.01,
		});
		expect(overallRoom(facts({ result: -1_000 })).kind).toBe("reached");
	});
	it("is reached also when another result is missing", () => {
		expect(overallRoom(facts({ result: -1_200, missingCount: 1 })).kind).toBe(
			"reached",
		);
		expect(overallRoom(facts({ missingCount: 2 }))).toEqual({
			kind: "unknown",
			text: "Your overall room is unknown. 2 closed trades have no result.",
		});
	});
});

describe("overallDetail", () => {
	it("says where the limit is and how far the target is", () => {
		expect(overallDetail(facts(), "USD", formatMoney)).toEqual([
			"Overall loss limit $1,000.00: a balance of $9,000.00. It does not move up with your balance.",
			"Profit target $800.00: $1,050.50 to go, by closed trades.",
		]);
		expect(overallDetail(facts({ result: 800 }), "USD", formatMoney)[1]).toBe(
			"Profit target $800.00 reached by closed trades.",
		);
		expect(
			overallDetail(facts({ missingCount: 1 }), "USD", formatMoney)[1],
		).toContain("unknown");
	});
});

describe("overallAfterTrade", () => {
	const roomAfter = (
		trade: Parameters<typeof overallAfterTrade>[1],
		open = NOTHING_OPEN as { count: number; risk: number | null },
		patch: Partial<OverallFacts> = {},
	) => overallAfterTrade(facts(patch), trade, open, "USD", formatMoney);
	const planned = (risk: number | null) => ({ risk, exit: null });

	it("takes off the risk of the trade and of the open trades", () => {
		expect(roomAfter(planned(100)).text).toBe(
			"$649.50 left overall if this trade stops out.",
		);
		expect(roomAfter(planned(100), { count: 1, risk: 50 }).text).toBe(
			"$599.50 left overall if this trade and your open trade stop out.",
		);
	});
	it("warns when the stops reach the limit", () => {
		expect(roomAfter(planned(749.5))).toEqual({
			text: "You reach your overall loss limit if this trade stops out.",
			isWarning: true,
			reason: null,
		});
		expect(roomAfter(planned(700), { count: 2, risk: 60 })).toEqual({
			text: "You reach your overall loss limit if this trade and your open trades stop out.",
			isWarning: true,
			reason: null,
		});
	});
	it("names an open trade with an unknown risk", () => {
		expect(roomAfter(planned(100), { count: 2, risk: null }).text).toBe(
			"$649.50 left overall if this trade stops out. That leaves out your open trades, with an unknown risk.",
		);
	});
	it("shows only the room before the trade when its risk is unknown", () => {
		const text = "$749.50 left overall before this trade.";
		expect(roomAfter(planned(null)).text).toBe(text);
		expect(roomAfter({ risk: 100, exit: { at: NOW, netPnl: null } }).text).toBe(
			text,
		);
	});
	it("uses the result of a closed trade, not its stop", () => {
		expect(
			roomAfter(
				{ risk: 100, exit: { at: NOW, netPnl: 30 } },
				{ count: 1, risk: 50 },
			).text,
		).toBe("$779.50 left overall after this trade.");
		expect(
			roomAfter({ risk: 100, exit: { at: NOW, netPnl: -800 } }).isWarning,
		).toBe(true);
	});
	it("needs no date for a fixed limit", () => {
		const exit = { at: new Date(""), netPnl: -800 };
		expect(roomAfter({ risk: 100, exit }).isWarning).toBe(true);
	});
	it("says that the limit is reached, or what is missing", () => {
		expect(roomAfter(planned(1), NOTHING_OPEN, { result: -1_000 }).text).toBe(
			"Overall loss limit reached.",
		);
		expect(
			roomAfter(planned(1), NOTHING_OPEN, { startingBalance: null }).text,
		).toBe("Your overall room needs the starting balance of this account.");
	});
});

describe("the account form", () => {
	const parse = (limits: object) =>
		accountFormSchema.safeParse({
			name: "Funded",
			description: "",
			kind: AccountKind.Real,
			currency: "USD",
			startingBalance: "",
			overallLossLimit: "",
			profitTarget: "",
			overallLimitKind: OverallLimitKind.Fixed,
			overallLimitStop: "",
			overallLimitStopBalance: "",
			breakevenWithin: "",
			breakevenUnit: BreakevenUnit.Amount,
			...limits,
		});
	it("needs none of the limits, and refuses a value that is not an amount", () => {
		expect(parse({}).success).toBe(true);
		for (const value of ["0", "-5", "ten", "1,000"])
			expect(parse({ profitTarget: value }).success, value).toBe(false);
	});
	it("refuses a limit above the starting balance", () => {
		const { error } = parse({
			startingBalance: "100",
			overallLossLimit: "101",
		});
		expect(error?.issues[0].path).toEqual(["overallLossLimit"]);
		expect(isLimitInsideBalance({ overallLossLimit: "101" })).toBe(true);
	});
});
