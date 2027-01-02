import { describe, expect, it } from "vitest";
import { formatMoney } from "@/lib/currency";
import { evaluateHomeToday } from "@/lib/home-today";
import type { OpenPositionPrice } from "@/lib/open-position";
import {
	FIXED_LIMIT,
	OverallLimitKind,
	OverallLimitStop,
} from "@/lib/overall-limit";
import type { PropLimits } from "@/lib/prop-limits";
import type {
	ComplianceHistory,
	ComplianceTrade,
} from "@/lib/risk-rule-compliance";
import { DailyLossUnit, type RiskRules } from "@/lib/risk-rules";
import { isTodayFirst, leftOutText, todayText } from "@/lib/today-text";
import { TradeStatus } from "@/lib/trade";
import { UTC_DAY } from "@/lib/trading-day";

const NOW = new Date("2026-03-03T03:00:00Z");
const JUST_NOW = "2026-03-03T02:59:00Z";
const NEW_YORK = "America/New_York";

const closed = (
	id: number,
	exitISO: string,
	netPnl: number | null,
): ComplianceTrade => ({
	id,
	status: TradeStatus.Closed,
	entryDate: new Date(exitISO),
	exitDate: new Date(exitISO),
	netPnl,
	imported: false,
	plan: {
		initialStopPrice: null,
		initialRiskAmount: null,
		initialRiskPercent: null,
		initialRiskSnapshot: null,
	},
});

const price = (floatingResult: string | null, readAt: string | null) =>
	({ price: "1", floatingResult, readAt }) as OpenPositionPrice;

const history = (
	trades: ComplianceTrade[],
	rules?: Omit<RiskRules, "v">,
	timezone = "UTC",
): ComplianceHistory => ({
	currency: "USD",
	cashFlows: [],
	trades,
	versions: rules
		? [
				{
					version: 1,
					rules: { v: 1, ...rules },
					timezone,
					dayEndsAt: 0,
					effectiveFrom: new Date("2026-01-01T00:00:00Z"),
				},
			]
		: [],
});

const NO_LIMITS: PropLimits = {
	startingBalance: null,
	overallLossLimit: null,
	profitTarget: null,
	...FIXED_LIMIT,
};
const evaluate = (
	facts: ComplianceHistory,
	prices: OpenPositionPrice[] = [],
	limits: Partial<PropLimits> = {},
) =>
	evaluateHomeToday(facts, prices, {
		clock: UTC_DAY,
		now: NOW,
		limits: { ...NO_LIMITS, ...limits },
	});

const dailyLoss = (value: string) => ({
	dailyLoss: { unit: DailyLossUnit.Amount, value },
});
/** The limits as the meters say them. */
const left = (today: ReturnType<typeof evaluate>) =>
	text(today).limits.map((limit) => `${limit.name}: ${limit.left}`);
const text = (today: ReturnType<typeof evaluate>) =>
	todayText(today, "USD", NOW.getTime(), formatMoney);

describe("evaluateHomeToday", () => {
	const lateEvening = closed(1, "2026-03-02T20:00:00Z", -40);
	const today = closed(2, "2026-03-03T01:00:00Z", 15.5);

	it("uses the day of the rules, as the daily loss limit does", () => {
		const trades = [lateEvening, today];
		expect(evaluate(history(trades))).toMatchObject({
			dayKey: "2026-03-03",
			closed: { result: 15.5, missingCount: 0, count: 1 },
			rules: null,
			savedRules: null,
		});
		const inNewYork = evaluate(history(trades, dailyLoss("100"), NEW_YORK));
		expect(inNewYork).toMatchObject({
			dayKey: "2026-03-02",
			timezone: NEW_YORK,
			closed: { result: -24.5 },
		});
		expect(inNewYork.rules?.dailyLoss?.actual).toBe(24.5);
	});

	it("adds the open trades with a price, and names the ones without", () => {
		const result = evaluate(history([closed(1, JUST_NOW, null)]), [
			price("10.10", "2026-03-03T02:50:00Z"),
			price("-4.05", "2026-03-03T01:50:00Z"),
			price(null, "2026-03-03T00:00:00Z"),
			price(null, null),
		]);
		expect(result.open).toEqual({
			result: 6.05,
			count: 4,
			pricedCount: 2,
			readAt: "2026-03-03T01:50:00Z",
		});
		expect(leftOutText(result)).toBe(
			"Leaves out 2 open trades without a price and 1 closed trade without a result.",
		);
	});

	it("leaves out nothing when every trade has a result", () => {
		expect(leftOutText(evaluate(history([today])))).toBeNull();
	});
});

describe("todayText", () => {
	const loss = closed(1, JUST_NOW, -60);

	it("says what is left before the daily limit", () => {
		expect(text(evaluate(history([loss], dailyLoss("100"))))).toEqual({
			warnings: [],
			limits: [{ name: "Daily loss limit", left: "$40.00 left", used: 0.6 }],
			unknown: null,
			needsRules: false,
			reason: null,
			missing: null,
		});
	});

	it("says first that a limit is reached, and leaves out the room", () => {
		const rules = { ...dailyLoss("60"), maxTradesPerDay: 1 };
		expect(text(evaluate(history([loss], rules)))).toEqual({
			warnings: ["Daily loss limit reached.", "Trade limit reached."],
			limits: [],
			unknown: null,
			needsRules: false,
			reason: null,
			missing: null,
		});
	});

	it("does not guess when a closed trade has no result", () => {
		const unknown = closed(1, JUST_NOW, null);
		expect(text(evaluate(history([unknown], dailyLoss("100"))))).toEqual({
			warnings: [],
			limits: [],
			unknown:
				"Your room left today is unknown. 1 closed trade today has no P&L.",
			needsRules: false,
			reason: null,
			missing: null,
		});
	});

	it("shows a wait after a loss until it is over", () => {
		const rules = { cooldown: { afterLosses: 1, minutes: 30 } };
		const facts = history(
			[closed(1, "2026-03-03T02:50:00Z", -10)],
			rules,
			NEW_YORK,
		);
		expect(text(evaluate(facts)).warnings).toEqual(["Resting until 22:20."]);
		const later = new Date("2026-03-03T03:21:00Z").getTime();
		expect(
			todayText(evaluate(facts), "USD", later, formatMoney).warnings,
		).toEqual([]);
	});

	it("offers rules when there is no loss limit", () => {
		expect(text(evaluate(history([loss])))).toEqual({
			warnings: [],
			limits: [],
			unknown: null,
			needsRules: true,
			reason: null,
			missing: null,
		});
		expect(text(evaluate(history([loss], { maxTradesPerDay: 3 })))).toEqual({
			warnings: [],
			limits: [{ name: "Trades today", left: "1 of 3", used: 1 / 3, steps: 3 }],
			unknown: null,
			needsRules: true,
			reason: null,
			missing: null,
		});
	});
});

describe("isTodayFirst", () => {
	const isFirst = (trades: ComplianceTrade[], rules?: Omit<RiskRules, "v">) =>
		isTodayFirst(evaluate(history(trades, rules)), NOW.getTime());

	it("waits for the first closed trade of the day", () => {
		expect(isFirst([closed(1, "2026-03-01T10:00:00Z", 20)])).toBe(false);
		expect(isFirst([closed(1, JUST_NOW, 0)])).toBe(true);
		expect(isFirst([closed(1, JUST_NOW, null)])).toBe(true);
	});

	it("does not wait when a rest from yesterday is not over", () => {
		const late = closed(1, "2026-03-02T23:50:00Z", -10);
		expect(
			isFirst([late], { cooldown: { afterLosses: 1, minutes: 600 } }),
		).toBe(true);
	});
});

describe("todayText of a prop account", () => {
	const LIMITS = { startingBalance: "10000", overallLossLimit: "1000" };
	const loss = closed(1, JUST_NOW, -60);
	const old = (netPnl: number | null) =>
		closed(2, "2025-01-03T02:59:00Z", netPnl);
	const say = (
		trades: ComplianceTrade[],
		limits: Partial<PropLimits> = LIMITS,
		rules: Omit<RiskRules, "v"> | undefined = dailyLoss("100"),
	) => text(evaluate(history(trades, rules), [], limits));

	it("says what is left today and overall, from all closed trades", () => {
		expect(say([loss, old(-200)]).limits).toMatchObject([
			{ left: "$40.00 left" },
			{ left: "$740.00 left" },
		]);
	});

	it("does not move the overall limit up with a profit", () => {
		// A trailing limit would leave $1,000 after a new high.
		expect(say([loss, old(500)]).limits).toMatchObject([
			{ left: "$40.00 left" },
			{ left: "$1,440.00 left" },
		]);
	});

	it("leaves less room when the limit moves up, and says why", () => {
		const moving = {
			...LIMITS,
			overallLimitKind: OverallLimitKind.Trailing,
			overallLimitStop: OverallLimitStop.Never,
		};
		const facts = history([loss, old(500)], dailyLoss("100"));
		const found = evaluate(facts, [], moving);
		// The best day end is $10,500, so $9,500 is the lowest. The loss of today leaves $10,440.
		expect(text(found)).toMatchObject({
			limits: [{ left: "$40.00 left" }, { left: "$940.00 left" }],
			reason:
				"The lowest balance allowed is $9,500.00, from your best day end on 3 Jan 2025.",
		});
		const reached = evaluate(
			history([closed(1, JUST_NOW, -1_000), old(500)]),
			[],
			moving,
		);
		expect(text(reached)).toMatchObject({
			warnings: ["Overall loss limit reached."],
			limits: [],
			unknown: null,
			reason: expect.stringContaining("$9,500.00"),
		});
	});

	it("does not count open results", () => {
		const facts = history([loss], dailyLoss("100"));
		const found = evaluate(facts, [price("-900", JUST_NOW)], LIMITS);
		expect(left(found)).toEqual([
			"Daily loss limit: $40.00 left",
			"Overall loss limit: $940.00 left",
		]);
	});

	it("says nothing about room today when the overall limit is reached", () => {
		expect(say([loss, old(-940)])).toMatchObject({
			warnings: ["Overall loss limit reached."],
			limits: [],
			unknown: null,
		});
	});

	it("keeps the overall room when the daily limit is reached", () => {
		expect(say([loss], LIMITS, dailyLoss("60"))).toMatchObject({
			warnings: ["Daily loss limit reached."],
			limits: [{ name: "Overall loss limit", left: "$940.00 left" }],
		});
	});

	it("shows the overall room without rules, and still offers them", () => {
		const facts = history([loss]);
		expect(text(evaluate(facts, [], LIMITS))).toMatchObject({
			limits: [{ name: "Overall loss limit", left: "$940.00 left" }],
			needsRules: true,
		});
	});

	it("names the missing field of the account", () => {
		expect(say([loss], { overallLossLimit: "1000" })).toMatchObject({
			limits: [{ left: "$40.00 left" }],
			missing: "Your overall room needs the starting balance of this account.",
		});
		expect(say([loss], { profitTarget: "500" }).missing).toBe(
			"Your overall room needs the starting balance and the overall loss limit of this account.",
		);
	});

	it("is unknown, not a number, when a closed trade has no result", () => {
		expect(say([loss, old(null)])).toMatchObject({
			limits: [{ left: "$40.00 left" }],
			unknown: "Your overall room is unknown. 1 closed trade has no result.",
		});
	});
});
