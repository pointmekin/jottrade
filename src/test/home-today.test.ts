import { describe, expect, it } from "vitest";
import { evaluateHomeToday } from "@/lib/home-today";
import type { OpenPositionPrice } from "@/lib/open-position";
import type {
	ComplianceHistory,
	ComplianceTrade,
} from "@/lib/risk-rule-compliance";
import { DailyLossUnit, type RiskRules } from "@/lib/risk-rules";
import { leftOutText, todayText } from "@/lib/today-text";
import { TradeStatus } from "@/lib/trade";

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
					effectiveFrom: new Date("2026-01-01T00:00:00Z"),
				},
			]
		: [],
});

const evaluate = (facts: ComplianceHistory, prices: OpenPositionPrice[] = []) =>
	evaluateHomeToday(facts, prices, { timezone: "UTC", now: NOW });

const dailyLoss = (value: string) => ({
	dailyLoss: { unit: DailyLossUnit.Amount, value },
});
const text = (today: ReturnType<typeof evaluate>) =>
	todayText(today, "USD", NOW.getTime());

describe("evaluateHomeToday", () => {
	const lateEvening = closed(1, "2026-03-02T20:00:00Z", -40);
	const today = closed(2, "2026-03-03T01:00:00Z", 15.5);

	it("uses the day of the rules, as the daily loss limit does", () => {
		const trades = [lateEvening, today];
		expect(evaluate(history(trades))).toMatchObject({
			dayKey: "2026-03-03",
			closed: { result: 15.5, missingCount: 0 },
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
			room: "$40.00 left before your daily limit.",
			needsRules: false,
		});
	});

	it("says first that a limit is reached, and leaves out the room", () => {
		const rules = { ...dailyLoss("60"), maxTradesPerDay: 1 };
		expect(text(evaluate(history([loss], rules)))).toEqual({
			warnings: ["Daily loss limit reached.", "Trade limit reached."],
			room: null,
			needsRules: false,
		});
	});

	it("does not guess when a closed trade has no result", () => {
		const unknown = closed(1, JUST_NOW, null);
		expect(text(evaluate(history([unknown], dailyLoss("100"))))).toEqual({
			warnings: [],
			room: "Your room left today is unknown. 1 closed trade today has no P&L.",
			needsRules: false,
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
		expect(todayText(evaluate(facts), "USD", later).warnings).toEqual([]);
	});

	it("offers rules when there is no loss limit", () => {
		expect(text(evaluate(history([loss])))).toEqual({
			warnings: [],
			room: null,
			needsRules: true,
		});
		expect(text(evaluate(history([loss], { maxTradesPerDay: 3 })))).toEqual({
			warnings: [],
			room: "2 trades left today.",
			needsRules: true,
		});
	});
});
