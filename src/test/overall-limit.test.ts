import { describe, expect, it } from "vitest";
import { formatMoney } from "@/lib/currency";
import {
	checkOverallLimit,
	FIXED_LIMIT,
	limitRise,
	OverallLimitKind,
	type OverallLimitRule,
	OverallLimitStop,
	overallLimitPatch,
	overallLimitProblem,
} from "@/lib/overall-limit";
import {
	lowestBalance,
	lowestBalanceText,
	type OverallFacts,
	overallAfterTrade,
	overallDetail,
	overallFacts,
	overallRoom,
	type PropLimits,
} from "@/lib/prop-limits";
import type { RuleTrade } from "@/lib/risk-rule-evaluation";
import { suggestSize } from "@/lib/suggested-size";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { type DayClock, UTC_DAY } from "@/lib/trading-day";

const moving = (
	overallLimitStop: OverallLimitStop,
	overallLimitStopBalance: string | null = null,
): OverallLimitRule => ({
	overallLimitKind: OverallLimitKind.Trailing,
	overallLimitStop,
	overallLimitStopBalance,
});
const NEVER = moving(OverallLimitStop.Never);
const AT_START = moving(OverallLimitStop.Start);

const limitsOf = (rule: OverallLimitRule): PropLimits => ({
	startingBalance: "50000",
	overallLossLimit: "2000",
	profitTarget: null,
	...rule,
});
const closed = (at: string, netPnl: number | null): RuleTrade => ({
	status: TradeStatus.Closed,
	entryDate: new Date(at),
	exitDate: new Date(at),
	netPnl,
});
/** One trade at noon of each day from 1 December. */
const days = (...results: number[]) =>
	results.map((netPnl, index) =>
		closed(`2026-12-${String(index + 1).padStart(2, "0")}T12:00:00Z`, netPnl),
	);
const NOW = new Date("2026-12-20T12:00:00Z");
const factsOf = (
	trades: RuleTrade[],
	rule = NEVER,
	{ clock = UTC_DAY, now = NOW }: { clock?: DayClock; now?: Date } = {},
) => overallFacts(limitsOf(rule), trades, { clock, now }) as OverallFacts;
const roomOf = (...args: Parameters<typeof factsOf>) =>
	overallRoom(factsOf(...args));
const lowestOf = (...args: Parameters<typeof factsOf>) =>
	lowestBalance(factsOf(...args))?.balance;
const textOf = (...args: Parameters<typeof factsOf>) =>
	lowestBalanceText(factsOf(...args), "USD", formatMoney);

describe("a limit that moves up at the end of each day", () => {
	it("leaves $1,400 after day ends of $51,000 and $50,400", () => {
		const trades = days(1_000, -600);
		expect(roomOf(trades)).toEqual({ kind: "room", room: 1_400 });
		expect(textOf(trades)).toBe(
			"The lowest balance allowed is $49,000.00, from your best day end on 1 Dec.",
		);
		// The same days with a fixed limit.
		expect(roomOf(trades, FIXED_LIMIT)).toEqual({ kind: "room", room: 2_400 });
	});

	it("starts at the starting balance minus the limit, and a loss never moves it down", () => {
		expect(lowestOf([])).toBe(48_000);
		expect(lowestOf(days(-500, -700))).toBe(48_000);
		expect(lowestOf(days(1_000, -2_500, 400))).toBe(49_000);
		expect(textOf(days(-500))).toBe(
			"The lowest balance allowed is $48,000.00. It moves up after a day that ends above $50,000.00.",
		);
	});

	it("stays at the starting balance, at another balance, or never stops", () => {
		for (const day of [2_000, 2_000.01, 9_000]) {
			expect(lowestOf(days(day), AT_START)).toBe(50_000);
			expect(lowestOf(days(day, 5_000, -100), AT_START)).toBe(50_000);
		}
		expect(textOf(days(1_999.99), AT_START)).toContain("$49,999.99, from");
		expect(roomOf(days(2_500, -100), AT_START)).toEqual({
			kind: "room",
			room: 2_400,
		});
		expect(textOf(days(1_000, 1_500, 3_000), AT_START)).toBe(
			"The lowest balance allowed is $50,000.00. It stopped there after your day end on 2 Dec.",
		);
		const atOther = moving(OverallLimitStop.Balance, "50100");
		expect(lowestOf(days(2_099), atOther)).toBe(50_099);
		expect(lowestOf(days(9_000), atOther)).toBe(50_100);
		expect(lowestOf(days(9_000))).toBe(57_000);
	});

	it("is reached exactly at the lowest balance allowed", () => {
		expect(roomOf(days(1_000, -1_999.99))).toEqual({
			kind: "room",
			room: 0.01,
		});
		expect(roomOf(days(1_000, -2_000)).kind).toBe("reached");
	});

	it("adds cents without a rest", () => {
		const trades = days(...Array.from({ length: 15 }, () => 0.1));
		expect(lowestOf(trades)).toBe(48_001.5);
		expect(roomOf(trades)).toEqual({ kind: "room", room: 2_000 });
	});

	it("rounds once when a result has parts of a cent", () => {
		// The exact room is $1,500.002. Two rounded parts would leave $1,500.01.
		expect(roomOf(days(1_000.004, -499.998))).toEqual({
			kind: "room",
			room: 1_500,
		});
		expect(textOf(days(0.1, 0.2, -0.3, 0.3))).toContain("2 Dec.");
	});

	it("counts a win of today tomorrow", () => {
		const trades = [...days(500), closed("2026-12-20T09:00:00Z", 800)];
		expect(lowestOf(trades)).toBe(48_500);
		expect(roomOf(trades)).toEqual({ kind: "room", room: 2_800 });
		const at = (iso: string) => ({ now: new Date(iso) });
		expect(lowestOf(trades, NEVER, at("2026-12-20T23:59:59.999Z"))).toBe(
			48_500,
		);
		expect(lowestOf(trades, NEVER, at("2026-12-21T00:00:00Z"))).toBe(49_300);
	});

	it("uses the end of a day, not the highest moment in it", () => {
		const trades = [
			closed("2026-12-01T09:00:00Z", 1_500),
			closed("2026-12-01T15:00:00Z", -1_200),
		];
		expect(lowestOf(trades)).toBe(48_300);
	});

	it("counts a partial exit on its own day", () => {
		const at = (day: number) => new Date(`2026-12-0${day}T12:00:00Z`);
		const position = (status: string): RuleTrade => ({
			status,
			entryDate: at(1),
			exitDate: status === TradeStatus.Closed ? at(4) : null,
			netPnl: 300,
			realizations: [
				{ at: at(2), amount: 1_000 },
				{ at: at(4), amount: -700 },
			],
		});
		// The whole trade on its last day would leave $48,300 as the lowest.
		expect(lowestOf([position(TradeStatus.Closed)])).toBe(49_000);
		expect(lowestOf([position(TradeStatus.Open)])).toBe(49_000);
		expect(roomOf([position(TradeStatus.Closed)])).toEqual({
			kind: "room",
			room: 1_300,
		});
	});

	it("is the same for the same trades, whatever order they came in", () => {
		const trades = days(400, -300, 900, -150, 75.25);
		const late = [trades[3], trades[4], trades[1], trades[0], trades[2]];
		expect(factsOf(late)).toEqual(factsOf(trades));
		const without = trades.filter((_, index) => index !== 2);
		expect(factsOf([...without, trades[2]])).toEqual(factsOf(trades));
		expect(lowestOf(without)).toBe(48_400);
		expect(lowestOf(trades)).toBe(49_000);
	});

	it("works the day ends out again with another zone or end of the day", () => {
		// 23:00 on 1 December in UTC is 06:00 on 2 December in Bangkok.
		const trades = [
			closed("2026-12-01T12:00:00Z", 1_000),
			closed("2026-12-01T23:00:00Z", -400),
			closed("2026-12-02T12:00:00Z", 100),
		];
		const bangkok = (dayEndsAt: number) => ({
			clock: { timeZone: "Asia/Bangkok", dayEndsAt },
		});
		expect(lowestOf(trades)).toBe(48_700);
		expect(lowestOf(trades, NEVER, bangkok(0))).toBe(49_000);
		expect(lowestOf(trades, NEVER, bangkok(7))).toBe(48_700);
	});

	it("is unknown when a closed trade has no result", () => {
		const trades = [...days(1_000), closed("2026-12-02T12:00:00Z", null)];
		expect(roomOf(trades)).toEqual({
			kind: "unknown",
			text: "Your overall room is unknown. 1 closed trade has no result.",
		});
		expect(textOf(trades)).toBeNull();
	});

	it("needs the starting balance and the limit", () => {
		const facts = overallFacts(
			{ ...limitsOf(NEVER), startingBalance: null },
			days(1_000),
			{ clock: UTC_DAY, now: NOW },
		) as OverallFacts;
		expect(overallRoom(facts).kind).toBe("missing");
	});

	it("says how it moves, where it stops, and what a firm can do", () => {
		const detail = (rule: OverallLimitRule) =>
			overallDetail(factsOf(days(1_000), rule), "USD", formatMoney)[0];
		expect(detail(AT_START)).toBe(
			"Overall loss limit $2,000.00. It moves up at the end of each day. It stops at $50,000.00. JotTrade counts closed trades at the end of the day. A firm that follows open profit can be stricter.",
		);
		expect(detail(NEVER)).toContain("It has no balance where it stops.");
	});

	it("can walk one challenge over a list of days", () => {
		const results = [1_000, -600, 2_000, -100];
		const list = results.map((amount, index) => ({
			day: `2026-12-0${index + 1}`,
			amount,
		}));
		expect(
			list.map((_, index) => limitRise(list.slice(0, index), null)),
		).toEqual([
			{ amount: 0, day: null },
			{ amount: 1_000, day: "2026-12-01" },
			{ amount: 1_000, day: "2026-12-01" },
			{ amount: 2_400, day: "2026-12-03" },
		]);
	});
});

describe("a trade in Log trade with a limit that moves", () => {
	const sayAfter = (
		trade: Parameters<typeof overallAfterTrade>[1],
		trades = days(1_000, -600),
	) =>
		overallAfterTrade(
			factsOf(trades),
			trade,
			{ count: 0, risk: 0 },
			"USD",
			formatMoney,
		);

	it("takes the risk off the same room", () => {
		expect(sayAfter({ risk: 100, exit: null })).toEqual({
			text: "$1,300.00 left overall if this trade stops out.",
			isWarning: false,
			reason:
				"The lowest balance allowed is $49,000.00, from your best day end on 1 Dec.",
		});
	});

	it("says what the page says after the save, for an exit of today and of an earlier day", () => {
		for (const [at, netPnl] of [
			["2026-12-20T09:00:00Z", 900],
			["2026-12-05T09:00:00Z", 900],
			["2026-12-01T09:00:00Z", 900],
			["2026-12-05T09:00:00Z", -900],
		] as const) {
			const saved = [...days(1_000, -600), closed(at, netPnl)];
			const room = roomOf(saved);
			const shown = sayAfter({ risk: 50, exit: { at: new Date(at), netPnl } });
			expect(shown.text).toBe(
				`${formatMoney(room.kind === "room" ? room.room : 0, "USD")} left overall after this trade.`,
			);
			expect(shown.reason).toBe(textOf(saved));
		}
	});

	it("waits for the date of the exit", () => {
		const exit = { at: new Date(""), netPnl: 900 };
		expect(sayAfter({ risk: 50, exit }).text).toBe(
			"$1,400.00 left overall before this trade.",
		);
	});

	it("suggests a size inside the same room", () => {
		const context = {
			currency: "USD",
			version: null,
			dayKey: null,
			realizedPnl: 0,
			missingPnlCount: 0,
			enteredCount: 0,
			dayStartBalance: null,
			recentClosed: [],
		};
		// One lot of gold with a stop $10 away risks $1,000.
		const values = {
			symbol: "XAUUSD",
			side: TradeSide.Long,
			entryDate: NOW.toISOString(),
			entryPrice: "4000",
			initialStopPrice: "3990",
			quantity: "1",
		};
		const size = (rule: OverallLimitRule) =>
			suggestSize(values, context, [], factsOf(days(1_000, -600), rule));
		expect(size(NEVER)).toEqual({ size: "1.39" });
		expect(size(FIXED_LIMIT)).toEqual({ size: "2.39" });
	});
});

describe("the answers about the overall limit", () => {
	const problems = (limits: Parameters<typeof checkOverallLimit>[0]) => {
		const found: unknown[] = [];
		checkOverallLimit(
			{ startingBalance: "50000", overallLossLimit: "2000", ...limits },
			{ addIssue: (issue) => found.push(issue) },
		);
		return found;
	};
	const other = (overallLimitStopBalance: string) =>
		moving(OverallLimitStop.Balance, overallLimitStopBalance);

	it("asks where a limit that moves stops", () => {
		expect(problems(FIXED_LIMIT)).toEqual([]);
		expect(problems(AT_START)).toEqual([]);
		expect(problems(other("50100"))).toEqual([]);
		for (const wrong of [
			{ ...NEVER, overallLimitStop: "" as const },
			other(""),
			other("ten"),
			other("48000"),
		])
			expect(problems(wrong)).toHaveLength(1);
		expect(
			problems({ ...NEVER, overallLimitStop: "", overallLossLimit: "" }),
		).toEqual([]);
	});

	it("checks a part of the fields with the saved ones", () => {
		const saved = { ...limitsOf(other("50100")) };
		expect(overallLimitProblem(saved, { overallLossLimit: "2000" })).toBeNull();
		expect(
			overallLimitProblem(saved, {
				startingBalance: "100000",
				overallLossLimit: "5000",
			}),
		).toContain("above the starting balance minus the limit");
		expect(overallLimitProblem(saved, { overallLossLimit: null })).toBeNull();
		expect(overallLimitProblem(saved, FIXED_LIMIT)).toBeNull();
	});

	it("stores only what the kind needs", () => {
		const stale = { overallLimitStopBalance: "50100" };
		expect(overallLimitPatch({ ...AT_START, ...stale })).toEqual(AT_START);
		expect(overallLimitPatch(other("50100"))).toEqual(other("50100"));
		expect(overallLimitPatch({ ...FIXED_LIMIT, ...stale })).toEqual(
			FIXED_LIMIT,
		);
		expect(overallLimitPatch({ ...NEVER, overallLossLimit: "" })).toEqual(
			FIXED_LIMIT,
		);
		// An installed app from before this setting does not send it.
		expect(overallLimitPatch({ overallLossLimit: "2000" })).toBeNull();
		expect(overallLimitPatch({})).toBeNull();
	});
});
