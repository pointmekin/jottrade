import { describe, expect, it } from "vitest";
import { Broker } from "@/lib/broker";
import { BROKER_SYNC_SOURCES } from "@/lib/import-record";
import { savedFills } from "@/lib/losing-add";
import { newPosition, type PositionTrade } from "@/lib/open-positions";
import { ExecutionKind } from "@/lib/position";
import {
	type ComplianceTrade,
	evaluateCompliance,
} from "@/lib/risk-rule-compliance";
import {
	buildRuleContext,
	evaluateEntry,
	RiskRuleKind,
	RuleOutcome,
	type RuleVersion,
	ruleCheckSchema,
} from "@/lib/risk-rule-evaluation";
import { evaluateTradeNow } from "@/lib/risk-rule-trade-check";
import type { RiskRules } from "@/lib/risk-rules";
import { TradeSide, TradeStatus } from "@/lib/trade";

const at = (hour: number) => new Date(Date.UTC(2026, 2, 2, hour));
const BOTH = { noLosingAdds: true, maxOpenPositions: 1 } as const;
const versionOf = (
	rules: Omit<RiskRules, "v">,
	from = 0,
	version = 1,
): RuleVersion => ({
	version,
	rules: { v: 1, ...rules },
	timezone: "UTC",
	dayEndsAt: 0,
	effectiveFrom: at(from),
});

type Values = Partial<PositionTrade> & {
	price?: string | null;
	quantity?: string;
	/** Null is a close without a time. */
	closed?: number | null;
};
function held(id: number, hour: number, values: Values = {}): PositionTrade {
	const { price = "100", quantity = "1", closed, ...rest } = values;
	const status = closed === undefined ? TradeStatus.Open : TradeStatus.Closed;
	return {
		id,
		portfolioId: 7,
		symbol: "AAPL",
		side: TradeSide.Long,
		status,
		fills: savedFills({
			status,
			entryDate: at(hour),
			exitDate: closed ? at(closed) : null,
			entryPrice: price,
			quantity,
		}),
		imported: false,
		brokerSource: null,
		brokerTicket: null,
		isTyped: !rest.imported,
		...rest,
	};
}
const entry = (hour: number, price: number, quantity = 1) => ({
	kind: ExecutionKind.Entry,
	at: at(hour),
	price,
	quantity,
});

const historyOf = (positions: PositionTrade[], versions: RuleVersion[]) => ({
	versions,
	currency: "USD",
	cashFlows: [],
	positions,
	trades: positions.map(
		({ id, status, fills, imported }): ComplianceTrade => ({
			id,
			status,
			entryDate: fills[0].at ?? at(0),
			exitDate: null,
			netPnl: null,
			imported,
			plan: {
				initialStopPrice: null,
				initialRiskAmount: null,
				initialRiskPercent: null,
				initialRiskSnapshot: null,
			},
		}),
	),
});

/** What the form and the save say about a long AAPL at 12:00. */
function planned(
	positions: PositionTrade[],
	values: { symbol?: string; side?: TradeSide; entryPrice?: string } = {},
	rules: Omit<RiskRules, "v"> = BOTH,
) {
	const context = buildRuleContext(
		historyOf(positions, [versionOf(rules)]),
		at(12),
	);
	const { outcomes } = evaluateEntry(context, {
		entryDate: at(12),
		plan: null,
		exit: null,
		position: newPosition({
			symbol: "AAPL",
			side: TradeSide.Long,
			entryDate: at(12).toISOString(),
			entryPrice: "95",
			quantity: "1",
			...values,
		}),
	});
	const of = (kind: RiskRuleKind) => {
		const found = outcomes.find((item) => item.kind === kind);
		if (!found) throw new Error(`No result for ${kind}`);
		return found;
	};
	return {
		add: of(RiskRuleKind.LosingAdd),
		count: of(RiskRuleKind.OpenPositions),
	};
}
const { Pass, Violated, Unknown, NotSet } = RuleOutcome;

/** The results of every saved trade, as Insights counts them. */
function saved(positions: PositionTrade[], versions = [versionOf(BOTH)]) {
	const { tallies, violations } = evaluateCompliance(
		historyOf(positions, versions),
		{ from: null, to: null },
	);
	const of = (kind: RiskRuleKind) => {
		const tally = tallies.find((item) => item.kind === kind);
		return tally && [tally.pass, tally.violated, tally.unknown];
	};
	return {
		add: of(RiskRuleKind.LosingAdd),
		count: of(RiskRuleKind.OpenPositions),
		violations,
	};
}

describe("a new trade", () => {
	it("keeps both rules when nothing is open", () => {
		expect(planned([])).toMatchObject({
			add: { outcome: Pass },
			count: { outcome: Pass, limit: 1, actual: 1 },
		});
	});

	it("breaks both with a worse entry, and names the prices and the number", () => {
		expect(planned([held(1, 9)])).toMatchObject({
			add: { outcome: Violated, actual: 95, limit: 100, reason: null },
			count: { outcome: Violated, actual: 2, limit: 1 },
		});
	});

	it("breaks both with a second entry in the same minute", () => {
		const open = held(1, 12);
		expect(planned([open])).toMatchObject({
			add: { outcome: Violated, actual: 95, limit: 100 },
			count: { outcome: Violated, actual: 2 },
		});
		expect(saved([open, held(2, 12, { price: "95" })])).toMatchObject({
			add: [1, 1, 0],
			count: [1, 1, 0],
		});
	});

	it("does not call the same or a better price an add to a loss", () => {
		for (const entryPrice of ["100", "105"])
			expect(planned([held(1, 9)], { entryPrice }).add.outcome).toBe(Pass);
		const short = { side: TradeSide.Short };
		expect(planned([held(1, 9, short)], short).add.outcome).toBe(Pass);
		expect(
			planned([held(1, 9, short)], { ...short, entryPrice: "105" }).add,
		).toMatchObject({ outcome: Violated, actual: 105, limit: 100 });
	});

	it("does not count another symbol, another side, or a pending order", () => {
		for (const other of [
			{ symbol: "TSLA" },
			{ side: TradeSide.Short },
			{ status: TradeStatus.Pending },
		])
			expect(planned([held(1, 9, other)])).toMatchObject({
				add: { outcome: Pass },
				count: { outcome: Pass, actual: 1 },
			});
	});

	it("reads the symbol of a broker and the typed one as one symbol", () => {
		const open = [held(1, 9, { symbol: "EURUSDM", price: "1.2" })];
		expect(
			planned(open, { symbol: "eurusd", entryPrice: "1.1" }),
		).toMatchObject({
			add: { outcome: Violated },
			count: { outcome: Violated },
		});
	});

	it("counts only what was open at its entry", () => {
		expect(
			planned([held(1, 8, { closed: 9 }), held(2, 8, { closed: 12 })]).count
				.actual,
		).toBe(1);
		// Opened later, or closed later: a trade that the trader logs for an earlier time.
		expect(
			planned([held(1, 13), held(2, 8, { closed: 14 })]).count.actual,
		).toBe(2);
	});

	it("shortens an average with endless digits", () => {
		const open = [held(1, 8), held(2, 9, { price: "101", quantity: "2" })];
		expect(planned(open).add.limit).toBeCloseTo(100.7, 10);
	});

	it("is not known without a symbol, or when the open trades are missing", () => {
		expect(planned([], { symbol: " " })).toMatchObject({
			add: { outcome: Unknown, reason: "Enter a symbol" },
			count: { outcome: Unknown, reason: "Enter a symbol" },
		});
		const { outcomes } = evaluateEntry(
			buildRuleContext(
				{ ...historyOf([], [versionOf(BOTH)]), positions: undefined },
				at(12),
			),
			{ entryDate: at(12), plan: null, exit: null },
		);
		expect(outcomes.filter((item) => item.outcome !== NotSet)).toMatchObject([
			{ outcome: Unknown },
			{ outcome: Unknown },
		]);
	});

	it("needs a price only when a trade is open", () => {
		expect(planned([], { entryPrice: "" }).add.outcome).toBe(Pass);
		expect(planned([held(1, 9)], { entryPrice: "" }).add).toMatchObject({
			outcome: Unknown,
			reason: "this trade has no entry price",
		});
	});

	it("is not known when a close time is missing and it decides the answer", () => {
		const unclear = held(1, 8, { closed: null });
		expect(planned([unclear])).toMatchObject({
			add: { outcome: Unknown },
			count: {
				outcome: Unknown,
				actual: 1,
				limit: 1,
				reason: "an earlier trade has no known close time",
			},
		});
		const two = { maxOpenPositions: 2 };
		expect(planned([unclear], {}, two).count.outcome).toBe(Pass);
		expect(
			planned([unclear, held(2, 9), held(3, 9)], {}, two).count,
		).toMatchObject({ outcome: Violated, actual: 3 });
	});

	it("is not set in rules from before them", () => {
		expect(planned([held(1, 9)], {}, { maxTradesPerDay: 3 })).toMatchObject({
			add: { outcome: NotSet },
			count: { outcome: NotSet },
		});
	});
});

describe("saved trades", () => {
	it("counts a synced trade like a manual one", () => {
		const synced = { imported: true, brokerSource: "exness_api" };
		const { add, count, violations } = saved([
			held(1, 8, { ...synced, brokerTicket: "a" }),
			held(2, 9, { ...synced, brokerTicket: "b", price: "95" }),
		]);
		expect({ add, count }).toEqual({ add: [1, 1, 0], count: [1, 1, 0] });
		expect(violations).toMatchObject([
			{ tradeId: 2, imported: true },
			{ tradeId: 2, imported: true },
		]);
	});

	it.each([
		["a file", { brokerSource: "exness" }, { brokerSource: "exness" }],
		["a sync", { brokerTicket: "a" }, { brokerTicket: "a" }],
	])("reads the two rows of a partial close as one position: %s", (_, a, b) => {
		const row = {
			imported: true,
			brokerSource: BROKER_SYNC_SOURCES[Broker.Exness],
		};
		expect(
			saved([
				held(1, 8, { ...row, ...a, closed: 10 }),
				held(2, 8, { ...row, ...b }),
			]),
		).toMatchObject({ add: [2, 0, 0], count: [2, 0, 0] });
	});

	it("counts two positions that a broker numbers, or that a trader logged, in one minute", () => {
		const row = {
			imported: true,
			brokerSource: BROKER_SYNC_SOURCES[Broker.Exness],
		};
		expect(
			saved([
				held(1, 8, { ...row, brokerTicket: "a" }),
				held(2, 8, { ...row, brokerTicket: "b" }),
			]).count,
		).toEqual([1, 1, 0]);
		expect(saved([held(1, 8), held(2, 8)]).count).toEqual([1, 1, 0]);
	});

	it("checks an older trade only against what was open at its entry", () => {
		expect(
			saved([held(9, 8, { closed: 9 }), held(1, 10), held(2, 11)]).count,
		).toEqual([2, 1, 0]);
	});

	it("counts a later entry of one position as an add on its own day, and as one position", () => {
		const later = new Date(Date.UTC(2026, 2, 3, 9));
		const position = held(1, 8, {
			fills: [entry(8, 100), { ...entry(0, 90), at: later }],
		});
		const { add, count, violations } = saved([position]);
		expect({ add, count }).toEqual({ add: [0, 1, 0], count: [1, 0, 0] });
		expect(violations).toMatchObject([
			{ dayKey: "2026-03-03", at: later.toISOString(), actual: 90, limit: 100 },
		]);
	});

	it("uses the rules of the time of each entry", () => {
		const position = held(1, 8, { fills: [entry(8, 100), entry(10, 90)] });
		const on = versionOf({ noLosingAdds: true }, 0, 1);
		const off = versionOf({ maxTradesPerDay: 9 }, 9, 2);
		expect(saved([position], [on, off]).add).toEqual([1, 0, 0]);
		expect(
			saved(
				[position],
				[versionOf({ maxTradesPerDay: 9 }), { ...on, effectiveFrom: at(9) }],
			).add,
		).toEqual([0, 1, 0]);
	});

	it("says the same on the page of the trade", () => {
		const history = historyOf(
			[held(1, 8, { fills: [entry(8, 100), entry(10, 90)] }), held(2, 11)],
			[versionOf(BOTH)],
		);
		const outcomeOf = (id: number, kind: RiskRuleKind) =>
			evaluateTradeNow(history, id)?.outcomes.find((item) => item.kind === kind)
				?.outcome;
		expect(outcomeOf(1, RiskRuleKind.LosingAdd)).toBe(Violated);
		expect(outcomeOf(1, RiskRuleKind.OpenPositions)).toBe(Pass);
		expect(outcomeOf(2, RiskRuleKind.LosingAdd)).toBe(Pass);
		expect(outcomeOf(2, RiskRuleKind.OpenPositions)).toBe(Violated);
	});

	it("reads a check that was stored before the rules with no change", () => {
		const stored = {
			v: 1,
			version: 1,
			timezone: "UTC",
			dayKey: "2026-03-02",
			outcomes: [
				{
					kind: RiskRuleKind.Cooldown,
					outcome: Pass,
					limit: 30,
					actual: 1,
					reason: null,
					until: null,
				},
			],
			evaluatedAt: at(12).toISOString(),
			captureSource: "MANUAL",
			acknowledged: false,
			note: null,
			reason: null,
		};
		expect(ruleCheckSchema.safeParse(stored)).toMatchObject({
			success: true,
			data: stored,
		});
	});
});
