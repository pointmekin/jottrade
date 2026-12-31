import { describe, expect, it } from "vitest";
import {
	countWithMistake,
	groupRule,
	habitGroups,
	habitName,
	habitRule,
	habitSearch,
	habitsOf,
	losingAddRows,
} from "@/lib/habits";
import { HabitGroup } from "@/lib/insights";
import { NO_STRATEGY } from "@/lib/journal-search";
import { type AddCheck, AddGap, AddOutcome } from "@/lib/losing-add";
import { RuleOutcome } from "@/lib/risk-rule-evaluation";
import { insightTrade } from "./insight-trade-fixture";

const none = { ruleCheck: new Map(), usesStrategies: true };

describe("habitsOf", () => {
	it("gives a trade each habit that it has", () => {
		expect(
			habitsOf(
				{ id: 1, mistake: "FOMO", setupId: null },
				{
					ruleCheck: new Map([[1, RuleOutcome.Violated]]),
					usesStrategies: true,
				},
			),
		).toEqual(["mistake:FOMO", "no-strategy", "broke-rule"]);
	});

	it("gives a habit for each mistake of a trade", () => {
		expect(
			habitsOf({ id: 1, mistake: "FOMO,Oversize Position", setupId: 3 }, none),
		).toEqual(["mistake:FOMO", "mistake:Oversize Position"]);
	});

	it("gives no habit to a clean trade, and reads the old 'None' as no mistake", () => {
		expect(habitsOf({ id: 1, mistake: "__none__", setupId: 3 }, none)).toEqual(
			[],
		);
	});

	it("leaves out No strategy when no trade in the period has one", () => {
		expect(
			habitsOf(
				{ id: 1, mistake: null, setupId: null },
				{ ...none, usesStrategies: false },
			),
		).toEqual([]);
	});
});

describe("habitGroups", () => {
	const trades = [
		{
			...insightTrade(1, "2026-03-02T08:00:00Z", -30, { r: -1 }),
			habits: ["mistake:FOMO", "no-strategy"],
		},
		{
			...insightTrade(2, "2026-03-02T09:00:00Z", -5),
			habits: ["mistake:FOMO"],
		},
		{ ...insightTrade(3, "2026-03-02T10:00:00Z", 50), habits: [] },
	];

	it("puts the lowest result first and a trade with two habits in both", () => {
		expect(habitGroups(trades)).toMatchObject([
			{ key: "mistake:FOMO", name: "FOMO", count: 2, totalPnl: -35, avgR: -1 },
			{ key: "no-strategy", name: "No strategy", count: 1, totalPnl: -30 },
		]);
		expect(countWithMistake(trades)).toBe(2);
	});

	it("has no group in an account with no mistakes", () => {
		expect(habitGroups([trades[2]])).toEqual([]);
		expect(countWithMistake([trades[2]])).toBe(0);
	});

	it("shows the name of a mistake, and filters by its stored value", () => {
		expect(habitName("mistake:Moved Stop Loss")).toBe("Moved stop");
		expect(habitSearch("mistake:Moved Stop Loss")).toEqual({
			mistake: "Moved Stop Loss",
		});
	});

	it("opens the same trades in Trades", () => {
		expect(habitSearch("mistake:FOMO")).toEqual({ mistake: "FOMO" });
		expect(habitSearch("no-strategy")).toEqual({ setupId: NO_STRATEGY });
		expect(habitSearch("broke-rule")).toEqual({
			ruleCheck: RuleOutcome.Violated,
		});
	});
});

describe("losingAddRows", () => {
	const trades = Array.from({ length: 60 }, (_, index) =>
		insightTrade(
			index,
			new Date(Date.UTC(2026, 2, 1, index)).toISOString(),
			index % 2 ? 20 + (index % 5) : -30 - (index % 7),
		),
	);
	const checksOf = (even: AddCheck, odd: AddCheck) =>
		new Map(trades.map(({ id }) => [id, id % 2 ? odd : even]));
	const added = { outcome: AddOutcome.Added } as AddCheck;
	const notKnown = { outcome: AddOutcome.Unknown, gap: AddGap.OwnPrice };

	it("compares the adds with the trades that are known not to be one", () => {
		const { rows, notKnown: missing } = losingAddRows(
			trades,
			checksOf(added, { outcome: AddOutcome.NotAdded }),
		);
		expect(missing).toBe(0);
		expect(rows).toMatchObject([
			{ key: HabitGroup.AddedToLosing, count: 30, othersAvg: 22 },
		]);
	});

	it("does not count a trade that is not known as good", () => {
		expect(losingAddRows(trades, checksOf(added, notKnown))).toMatchObject({
			rows: [{ count: 30, othersAvg: null }],
			notKnown: 30,
		});
	});
});

describe("what to do about a habit", () => {
	it("suggests a rule only for a habit that a rule can check", () => {
		expect(habitRule("mistake:Revenge Trading", 100)).toEqual({
			afterLosses: 1,
			minutes: 30,
		});
		expect(habitRule("mistake:Oversize Position", 120)).toEqual({
			riskAmount: 120,
		});
		expect(habitRule("mistake:Oversize Position", null)).toBeNull();
		expect(habitRule("mistake:FOMO", 100)).toBeNull();
		expect(habitRule("no-strategy", 100)).toBeNull();
	});

	it("suggests the limit that leaves the trades before the group", () => {
		expect(groupRule(HabitGroup.DayFirst)).toBeNull();
		expect(groupRule(HabitGroup.DayFourth)).toEqual({ tradesPerDay: 3 });
		expect(groupRule(HabitGroup.WaitUnder15)).toEqual({
			afterLosses: 1,
			minutes: 15,
		});
		expect(groupRule(HabitGroup.AfterWin)).toBeNull();
	});
});
