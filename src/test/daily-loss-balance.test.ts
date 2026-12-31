import { describe, expect, it } from "vitest";
import { AccountEntryKind } from "@/lib/account-entry";
import {
	type ComplianceHistory,
	type ComplianceTrade,
	checkRules,
} from "@/lib/risk-rule-compliance";
import {
	dailyLossLimit,
	dayStartBalance,
	RiskRuleKind,
	RuleOutcome,
	type RuleVersion,
} from "@/lib/risk-rule-evaluation";
import { DailyLossUnit } from "@/lib/risk-rules";
import { TradeStatus } from "@/lib/trade";
import { accountClock, tradingDayStart } from "@/lib/trading-day";

const ALL = { from: null, to: null };
const HOUR_MS = 3_600_000;

const percentRule = (patch: Partial<RuleVersion> = {}): RuleVersion => ({
	version: 1,
	rules: {
		v: 1,
		dailyLoss: { unit: DailyLossUnit.BalancePercent, value: "1" },
	},
	timezone: "UTC",
	dayEndsAt: 0,
	effectiveFrom: new Date("2026-01-01T00:00:00Z"),
	...patch,
});

const deposit = (at: string | Date, amount: number) => ({
	occurredAt: new Date(at),
	amount,
	kind: AccountEntryKind.Deposit,
});

const closed = (
	id: number,
	at: string | Date,
	netPnl: number | null,
	patch: Partial<ComplianceTrade> = {},
): ComplianceTrade => ({
	id,
	status: TradeStatus.Closed,
	entryDate: new Date(at),
	exitDate: new Date(at),
	netPnl,
	imported: false,
	plan: {
		initialStopPrice: null,
		initialRiskAmount: null,
		initialRiskPercent: null,
		initialRiskSnapshot: null,
	},
	...patch,
});

const history = (patch: Partial<ComplianceHistory>): ComplianceHistory => ({
	versions: [percentRule()],
	currency: "USD",
	trades: [],
	cashFlows: [],
	...patch,
});

const outcomeOn = (facts: ComplianceHistory, day: string) =>
	checkRules(facts, ALL)
		.days()
		.find(({ dayKey }) => dayKey === day)?.outcome;

const limitsOf = (facts: ComplianceHistory) =>
	checkRules(facts, ALL)
		.result()
		.violations.filter(({ kind }) => kind === RiskRuleKind.DailyLoss)
		.map(({ dayKey, limit, actual }) => ({ dayKey, limit, actual }));

const CLOCKS = [
	{ timezone: "UTC", dayEndsAt: 0 },
	{ timezone: "America/New_York", dayEndsAt: 17 },
	{ timezone: "Asia/Bangkok", dayEndsAt: 5 },
];

/** The same numbers in each run, so a failure can be repeated. */
function randomNumbers() {
	let seed = 1;
	return (max: number) => {
		seed = (seed * 48_271) % 2_147_483_647;
		return seed % max;
	};
}

/** Six days that each lose one cent less than the limit, the limit, or one cent more. */
function accountNearLimit(
	rule: RuleVersion,
	random: ReturnType<typeof randomNumbers>,
) {
	const facts = history({
		versions: [rule],
		cashFlows: [deposit("2026-01-02", 1_000 + random(900_000) / 100)],
	});
	const days = ["06", "07", "08", "09", "10", "11"].map((day, index) => {
		const dayKey = `2026-03-${day}`;
		const start = tradingDayStart(dayKey, accountClock(rule));
		const balance = dayStartBalance(facts, start);
		const limit = dailyLossLimit(rule.rules, balance) ?? 0;
		const cents = Math.round(limit * 100) + random(3) - 1;
		const first = random(cents);
		const at = (hours: number) => new Date(start.getTime() + hours * HOUR_MS);
		// The later day comes first, because the database gives no order.
		facts.trades.unshift(
			closed(index * 2, at(1), -first / 100),
			closed(index * 2 + 1, at(2), -(cents - first) / 100),
		);
		facts.cashFlows.unshift(deposit(start, random(5_000) / 100));
		return { dayKey, limit, actual: cents / 100 };
	});
	return { facts, days };
}

describe("the day-start balance of a percent daily loss limit", () => {
	it("leaves out a deposit at the first instant of the day and a withdrawal in the day", () => {
		const facts = history({
			trades: [closed(1, "2026-03-02T09:00:00Z", -100)],
			cashFlows: [
				deposit("2026-03-01T23:59:59.999Z", 10_000),
				deposit("2026-03-02T00:00:00Z", 50_000),
				deposit("2026-03-02T08:00:00Z", -9_000),
			],
		});
		expect(limitsOf(facts)).toEqual([
			{ dayKey: "2026-03-02", limit: 100, actual: 100 },
		]);
	});

	it("is unknown for a balance of zero, below zero, or after a trade without P&L", () => {
		const loss = closed(1, "2026-03-02T09:00:00Z", -100);
		const outcome = (patch: Partial<ComplianceHistory>) =>
			outcomeOn(history({ trades: [loss], ...patch }), "2026-03-02");
		const funded = [deposit("2026-03-01T00:00:00Z", 10_000)];

		expect(outcome({})).toBe(RuleOutcome.Unknown);
		expect(outcome({ cashFlows: [deposit("2026-03-01", -5)] })).toBe(
			RuleOutcome.Unknown,
		);
		expect(
			outcome({
				cashFlows: funded,
				trades: [closed(2, "2026-03-01T09:00:00Z", null), loss],
			}),
		).toBe(RuleOutcome.Unknown);
		expect(
			outcome({
				cashFlows: funded,
				trades: [closed(2, "2026-03-03T09:00:00Z", null), loss],
			}),
		).toBe(RuleOutcome.Violated);
	});

	it("counts the earlier exits of an open position", () => {
		const open = closed(1, "2026-03-01T08:00:00Z", null, {
			status: TradeStatus.Open,
			exitDate: null,
			realizations: [
				{ at: new Date("2026-03-01T09:00:00Z"), amount: 5_000 },
				{ at: new Date("2026-03-02T10:00:00Z"), amount: -150 },
			],
		});
		const facts = history({
			trades: [open],
			cashFlows: [deposit("2026-02-01T00:00:00Z", 10_000)],
		});
		expect(limitsOf(facts)).toEqual([
			{ dayKey: "2026-03-02", limit: 150, actual: 150 },
		]);
	});

	it("starts the day on the clock of the rule across a clock change", () => {
		// New York skips from 02:00 to 03:00 on 8 March. The next day ends at 17:00 EDT, 21:00Z.
		const facts = history({
			versions: [percentRule({ timezone: "America/New_York", dayEndsAt: 17 })],
			trades: [closed(1, "2026-03-08T21:30:00Z", -200)],
			cashFlows: [
				deposit("2026-03-08T20:59:59Z", 20_000),
				deposit("2026-03-08T21:00:00Z", 10_000),
			],
		});
		expect(limitsOf(facts)).toEqual([
			{ dayKey: "2026-03-09", limit: 200, actual: 200 },
		]);
	});

	it("gives the balance of the entry check when each loss is at the limit", () => {
		const random = randomNumbers();
		let atLimit = 0;
		for (let account = 0; account < 300; account += 1) {
			const { facts, days } = accountNearLimit(
				percentRule(CLOCKS[account % CLOCKS.length]),
				random,
			);
			expect(limitsOf(facts)).toEqual(
				days.filter(({ limit, actual }) => actual >= limit).reverse(),
			);
			atLimit += days.filter(({ limit, actual }) => actual === limit).length;
		}
		expect(atLimit).toBeGreaterThan(400);
	});
});

it("reads the cash of the account once, not once per day", () => {
	const readsFor = (days: number) => {
		let reads = 0;
		const counted = <T extends object>(item: T, key: string, value: unknown) =>
			Object.defineProperty(item, key, {
				enumerable: true,
				get: () => {
					reads += 1;
					return value;
				},
			});
		const start = Date.parse("2026-02-01T09:00:00Z");
		const early = closed(0, "2026-01-05T09:00:00Z", 10);
		checkRules(
			history({
				trades: [
					counted(early, "realizations", [{ at: early.exitDate, amount: 10 }]),
					...Array.from({ length: days }, (_, day) =>
						closed(day + 1, new Date(start + day * 24 * HOUR_MS), -10),
					),
				],
				cashFlows: [
					counted(deposit("2026-01-02", 10_000), "amount", 10_000),
					counted(deposit("2026-01-03", 500), "amount", 500),
				],
			}),
			ALL,
		);
		return reads;
	};
	expect(readsFor(40)).toBe(readsFor(2));
});
