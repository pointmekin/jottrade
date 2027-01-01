import { describe, expect, it } from "vitest";
import {
	type ChallengeExit,
	ChallengeOutcome,
	type ChallengeRules,
	challengeDays,
	startsWith,
	testChallenge,
	usualDays,
	walkStart,
} from "@/lib/challenge-test";
import {
	FIXED_LIMIT,
	OverallLimitKind,
	type OverallLimitRule,
	OverallLimitStop,
} from "@/lib/overall-limit";
import { overallFacts, overallRoom } from "@/lib/prop-limits";
import {
	buildRuleContext,
	dailyLoss,
	RuleOutcome,
	type RuleTrade,
} from "@/lib/risk-rule-evaluation";
import { DailyLossUnit } from "@/lib/risk-rules";
import { TradeStatus } from "@/lib/trade";
import { type DayClock, UTC_DAY } from "@/lib/trading-day";

const { Target, DailyLimit, OverallLimit, Unfinished, Unknown } =
	ChallengeOutcome;
const moving = (
	overallLimitStop: OverallLimitStop,
	overallLimitStopBalance: string | null = null,
): OverallLimitRule => ({
	overallLimitKind: OverallLimitKind.Trailing,
	overallLimitStop,
	overallLimitStopBalance,
});
const NEVER = moving(OverallLimitStop.Never);

const rulesOf = (changes: Partial<ChallengeRules> = {}): ChallengeRules => ({
	startingBalance: 10_000,
	lossLimit: 1_000,
	target: 800,
	minDays: 3,
	dailyLoss: { unit: DailyLossUnit.Amount, value: "500" },
	overall: FIXED_LIMIT,
	...changes,
});

const dayKey = (index: number) =>
	new Date(Date.UTC(2026, 10, 1 + index)).toISOString().slice(0, 10);
/** One list of results for each day, one hour between two exits. */
const exitsOf = (days: (number | null)[][]): ChallengeExit[] =>
	days.flatMap((results, index) =>
		results.map((amount, hour) => ({
			at: new Date(Date.UTC(2026, 10, 1 + index, 8 + hour)),
			amount,
		})),
	);
const NOW = new Date("2027-06-01T12:00:00Z");
const daysOf = (...days: (number | null)[][]) =>
	challengeDays(exitsOf(days), { clock: UTC_DAY, now: NOW });
const first = (rules: Partial<ChallengeRules>, ...days: (number | null)[][]) =>
	walkStart(daysOf(...days), 0, rulesOf(rules));
const short = (rules: Partial<ChallengeRules>, ...days: (number | null)[][]) =>
	testChallenge(daysOf(...days), rulesOf(rules)).map(
		({ outcome, endDay, tradingDays }) => [
			outcome,
			Number(endDay.slice(-2)),
			tradingDays,
		],
	);

/** The pull request of issue #243 shows each step of these eight days, worked out by hand. */
const BY_HAND = [
	[400],
	[300, -100],
	[300],
	[-500],
	[700],
	[-450],
	[-450],
	[-200],
];

describe("a journal worked out by hand", () => {
	it("gives each start with a fixed limit", () => {
		expect(short({}, ...BY_HAND)).toEqual([
			[Target, 3, 3],
			[DailyLimit, 4, 3],
			[DailyLimit, 4, 2],
			[DailyLimit, 4, 1],
			[Unfinished, 8, 4],
			[OverallLimit, 8, 3],
			[Unfinished, 8, 2],
			[Unfinished, 8, 1],
		]);
	});

	it("gives another count with a limit that moves, because each start has its own", () => {
		expect(short({ overall: NEVER }, ...BY_HAND)).toEqual([
			[Target, 3, 3],
			[DailyLimit, 4, 3],
			[DailyLimit, 4, 2],
			[DailyLimit, 4, 1],
			[OverallLimit, 8, 4],
			[OverallLimit, 8, 3],
			[Unfinished, 8, 2],
			[Unfinished, 8, 1],
		]);
	});

	it("shows the lowest balance allowed of each day", () => {
		const lowest: number[] = [];
		walkStart(daysOf(...BY_HAND), 4, rulesOf({ overall: NEVER }), (_, at) =>
			lowest.push(at),
		);
		expect(lowest).toEqual([9_000, 9_700, 9_700, 9_700]);
	});
});

describe("the edges", () => {
	it("reaches a limit and the target at the exact amount", () => {
		expect(first({}, [-500]).outcome).toBe(DailyLimit);
		expect(first({}, [-499.99]).outcome).toBe(Unfinished);
		expect(first({ dailyLoss: undefined }, [-400], [-600]).outcome).toBe(
			OverallLimit,
		);
		expect(first({ dailyLoss: undefined }, [-400], [-599.99]).outcome).toBe(
			Unfinished,
		);
		expect(first({ minDays: 1 }, [800]).outcome).toBe(Target);
		expect(first({ minDays: 1 }, [799.99]).outcome).toBe(Unfinished);
	});

	it("does not lose a cent in a long sum", () => {
		const tenths = Array.from({ length: 30 }, () => 0.1);
		expect(first({ minDays: 1, target: 3 }, tenths).outcome).toBe(Target);
	});

	it("takes the first one of a day that reaches both", () => {
		expect(first({ minDays: 1 }, [800, -1_300]).outcome).toBe(Target);
		expect(first({ minDays: 1 }, [-500, 1_300]).outcome).toBe(DailyLimit);
	});

	it("takes the limit when one exit leaves the balance at the target and reaches the daily limit", () => {
		expect(first({ minDays: 2 }, [1_500], [-500]).outcome).toBe(DailyLimit);
	});

	it("names the overall limit when one exit reaches both limits", () => {
		expect(first({}, [-1_000]).outcome).toBe(OverallLimit);
	});

	it("adds exits at the same time together, because their order is unknown", () => {
		const at = new Date("2026-11-01T08:00:00Z");
		const days = challengeDays(
			[
				{ at, amount: -600 },
				{ at, amount: 200 },
			],
			{ clock: UTC_DAY, now: NOW },
		);
		expect(walkStart(days, 0, rulesOf()).outcome).toBe(Unfinished);
	});

	it("waits for the fewest trading days, and then needs the target at that moment", () => {
		expect(first({}, [900], [0], [0])).toMatchObject({
			outcome: Target,
			tradingDays: 3,
		});
		expect(first({}, [900], [0], [-200], [100])).toMatchObject({
			outcome: Target,
			tradingDays: 4,
		});
		expect(first({}, [900], [0]).outcome).toBe(Unfinished);
	});

	it("moves the limit only at the end of a day", () => {
		const rules = { dailyLoss: undefined, minDays: 99, overall: NEVER };
		expect(first(rules, [900, -1_200]).outcome).toBe(Unfinished);
		expect(first(rules, [900], [-1_000]).outcome).toBe(OverallLimit);
	});

	it("stops the limit where the rule of the account stops it", () => {
		const rules = { dailyLoss: undefined, minDays: 99 };
		const days = [[1_500], [-1_400]];
		const atStart = moving(OverallLimitStop.Start);
		const at10100 = moving(OverallLimitStop.Balance, "10100");
		expect(first({ ...rules, overall: NEVER }, ...days).outcome).toBe(
			OverallLimit,
		);
		expect(first({ ...rules, overall: atStart }, ...days).outcome).toBe(
			Unfinished,
		);
		expect(first({ ...rules, overall: at10100 }, ...days).outcome).toBe(
			OverallLimit,
		);
	});

	it("takes a daily limit in percent from the balance at the start of the day", () => {
		const dailyLoss = { unit: DailyLossUnit.BalancePercent, value: "5" };
		const rules = { dailyLoss, minDays: 99 };
		expect(first(rules, [1_000], [-540]).outcome).toBe(Unfinished);
		expect(first(rules, [1_000], [-550]).outcome).toBe(DailyLimit);
	});

	it("stops at a closed trade without a result", () => {
		expect(first({}, [100], [null], [900]).outcome).toBe(Unknown);
		expect(first({}, [-500], [null]).outcome).toBe(DailyLimit);
	});
});

describe("the days", () => {
	const at = (time: string, amount = 1) => ({ at: new Date(time), amount });
	const keys = (
		exits: ChallengeExit[],
		clock: DayClock,
		range?: { from?: string; to?: string },
	) => challengeDays(exits, { clock, now: NOW }, range).map(({ day }) => day);

	it("uses the trading day of the account", () => {
		const exits = [at("2026-11-02T20:00:00Z"), at("2026-11-03T02:00:00Z")];
		expect(keys(exits, UTC_DAY)).toEqual(["2026-11-02", "2026-11-03"]);
		expect(keys(exits, { timeZone: "UTC", dayEndsAt: 5 })).toEqual([
			"2026-11-02",
		]);
		expect(keys(exits, { timeZone: "UTC", dayEndsAt: 17 })).toEqual([
			"2026-11-03",
		]);
		expect(keys(exits, { timeZone: "Asia/Bangkok", dayEndsAt: 0 })).toEqual([
			"2026-11-03",
		]);
	});

	it("leaves out today and later, the days without an exit, and the days outside the choice", () => {
		const exits = [
			at("2027-06-02T08:00:00Z"),
			at("2027-06-01T08:00:00Z"),
			at("2026-11-09T08:00:00Z"),
			at("2026-11-02T08:00:00Z"),
			at("2026-11-04T08:00:00Z"),
		];
		expect(keys(exits, UTC_DAY)).toEqual([
			"2026-11-02",
			"2026-11-04",
			"2026-11-09",
		]);
		expect(
			keys(exits, UTC_DAY, { from: "2026-11-03", to: "2026-11-04" }),
		).toEqual(["2026-11-04"]);
	});
});

it("gives the usual number of days from the starts that reached the target", () => {
	const starts = testChallenge(
		daysOf([800], [400], [400], [-10]),
		rulesOf({ minDays: 1 }),
	);
	expect(startsWith(starts, Target).map((start) => start.tradingDays)).toEqual([
		1, 2,
	]);
	expect(usualDays(starts)).toBe(2);
	expect(usualDays([])).toBeNull();
});

/** Repeats for each run, so a failure is the same each time. */
function randomOf(seed: number) {
	let state = seed;
	return () => {
		state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
		return state / 2_147_483_648;
	};
}

describe("the same rules as Home", () => {
	const random = randomOf(243);
	const journal = Array.from({ length: 30 }, () =>
		Array.from(
			{ length: 1 + Math.floor(random() * 3) },
			() => Math.round((random() - 0.5) * 60_000) / 100,
		),
	);

	it.each([
		["fixed", FIXED_LIMIT],
		["moving", NEVER],
		["moving to the start", moving(OverallLimitStop.Start)],
	])("reaches a limit at the same exit as Home, %s", (_, overall) => {
		const rules = rulesOf({ overall, target: 1_000_000 });
		const exits = exitsOf(journal);
		const days = daysOf(...journal);
		const limits = {
			startingBalance: "10000",
			overallLossLimit: "1000",
			profitTarget: null,
			...overall,
		};
		/** What Home shows a moment after an exit, for an account that started on this day. */
		const homeAt = (from: string, now: Date) => {
			const trades: RuleTrade[] = exits
				.filter(({ at }) => at.toISOString().slice(0, 10) >= from && at <= now)
				.map(({ at, amount }) => ({
					status: TradeStatus.Closed,
					entryDate: at,
					exitDate: at,
					netPnl: amount,
				}));
			const later = new Date(now.getTime() + 1);
			const facts = overallFacts(limits, trades, {
				clock: UTC_DAY,
				now: later,
			});
			if (facts && overallRoom(facts).kind === "reached") return OverallLimit;
			const version = {
				version: 1,
				rules: { v: 1 as const, dailyLoss: rules.dailyLoss },
				timezone: "UTC",
				dayEndsAt: 0,
				effectiveFrom: new Date(0),
			};
			const context = buildRuleContext(
				{ versions: [version], currency: "USD", trades, cashFlows: [] },
				later,
			);
			const entry = { entryDate: later, plan: null, exit: null };
			return dailyLoss(version.rules, context, entry).outcome ===
				RuleOutcome.Violated
				? DailyLimit
				: null;
		};
		const outcomes = new Set(
			testChallenge(days, rules).map(({ outcome }) => outcome),
		);
		expect(outcomes).toContain(DailyLimit);
		expect(outcomes).toContain(OverallLimit);
		for (const [index, { day }] of days.entries()) {
			const start = walkStart(days, index, rules);
			let atHome: ChallengeOutcome | null = null;
			const firstReached = exits
				.filter(({ at }) => at.toISOString().slice(0, 10) >= day)
				.find(({ at }) => {
					atHome = homeAt(day, at);
					return atHome;
				});
			expect([start.outcome, start.endDay], day).toEqual([
				atHome ?? Unfinished,
				firstReached?.at.toISOString().slice(0, 10) ?? dayKey(29),
			]);
		}
	});
});

it("works out 2,000 days with 10,000 exits, also when no start ends early", () => {
	const random = randomOf(1);
	const journal = Array.from({ length: 2_000 }, () =>
		Array.from({ length: 5 }, () => (random() - 0.5) * 0.2),
	);
	const days = challengeDays(exitsOf(journal), {
		clock: UTC_DAY,
		now: new Date("2040-01-01T00:00:00Z"),
	});
	const startedAt = performance.now();
	const starts = testChallenge(days, rulesOf({ overall: NEVER }));
	const took = performance.now() - startedAt;
	expect(startsWith(starts, Unfinished)).toHaveLength(2_000);
	expect(took).toBeLessThan(5_000);
}, 20_000);
