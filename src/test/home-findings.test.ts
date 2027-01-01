import { describe, expect, it } from "vitest";
import { formatMoney } from "@/lib/currency";
import { homeFindings } from "@/lib/home-findings";
import { summarizeInsight } from "@/lib/insight-groups";
import { HabitGroup } from "@/lib/insights";
import { positionTrack } from "@/lib/position-track";
import { savedRuleText } from "@/lib/rule-suggestion";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { counted } from "./trade-fixtures";

const row = (
	key: string,
	count: number,
	netPnl: number,
	othersAvg: number | null = 10,
) => ({
	...summarizeInsight(
		key,
		key,
		Array.from({ length: count }, () => ({ ...counted(netPnl), r: null })),
	),
	othersAvg,
});
const NONE = { habits: [], sequence: [], dayOrder: [], usualRisk: null };

describe("homeFindings", () => {
	it("starts with the largest loss, and gives three at most", () => {
		const found = homeFindings(
			{
				...NONE,
				habits: [
					row("a", 5, -10),
					row("b", 5, -30),
					row("c", 5, -20),
					row("d", 5, -5),
				],
			},
			{},
		);
		expect(found.map((item) => item.row.key)).toEqual(["b", "c", "a"]);
	});

	it("is quiet about a group that is not a finding", () => {
		expect(
			homeFindings({ ...NONE, habits: [row("a", 40, -100, null)] }, {}),
		).toEqual([]);
	});

	it("names a place in the order only when a rule can change it", () => {
		const found = homeFindings(
			{
				...NONE,
				sequence: [
					row(HabitGroup.AfterWin, 9, -50),
					row(HabitGroup.AfterLoss, 9, -40),
				],
			},
			{},
		);
		expect(found.map((item) => item.row.key)).toEqual([HabitGroup.AfterLoss]);
		expect(found[0].rule).toEqual({ afterLosses: 1, minutes: 30 });
	});
});

describe("savedRuleText", () => {
	const wait = { afterLosses: 1, minutes: 30 };
	it("shows the saved rule when it already does what the suggestion asks", () => {
		expect(
			savedRuleText(
				wait,
				{ v: 1, cooldown: { afterLosses: 1, minutes: 45 } },
				"USD",
				formatMoney,
			),
		).toBe("Your rule: wait 45 min after 1 loss in a row.");
		expect(
			savedRuleText(
				{ tradesPerDay: 2 },
				{ v: 1, maxTradesPerDay: 2 },
				"USD",
				formatMoney,
			),
		).toBe("Your rule: 2 trades a day.");
	});
	it("is null while the suggestion is stricter than the saved rule", () => {
		expect(
			savedRuleText(
				wait,
				{ v: 1, cooldown: { afterLosses: 3, minutes: 5 } },
				"USD",
				formatMoney,
			),
		).toBeNull();
		expect(savedRuleText(wait, { v: 1 }, "USD", formatMoney)).toBeNull();
	});
});

describe("positionTrack", () => {
	const long = {
		side: TradeSide.Long,
		status: TradeStatus.Open,
		entryPrice: "100",
		exitPrice: null,
		initialStopPrice: "90",
		managementStopPrice: "90",
		targetPrice: "120",
	};
	it("goes from the stop to the target, for Long and for Short", () => {
		expect(positionTrack(long, "105")).toEqual({
			stop: 0,
			entry: 1 / 3,
			now: 0.5,
			target: 1,
			r: 0.5,
		});
		const short = {
			...long,
			side: TradeSide.Short,
			initialStopPrice: "110",
			managementStopPrice: "110",
			targetPrice: "80",
		};
		expect(positionTrack(short, "95")).toEqual(positionTrack(long, "105"));
	});
	it("keeps a price past the stop on the track", () => {
		const track = positionTrack(long, "87.5");
		expect(track?.now).toBe(0);
		expect(track?.stop).toBeGreaterThan(0);
		expect(track?.r).toBe(-1.25);
	});
	it("counts R from the original stop after the stop moved", () => {
		const track = positionTrack({ ...long, managementStopPrice: "100" }, "110");
		expect(track?.stop).toBe(0);
		expect(track?.r).toBe(1);
	});
	it("has no stop and no R without a stop, and no track without a second price", () => {
		const noStop = {
			...long,
			initialStopPrice: null,
			managementStopPrice: null,
		};
		expect(positionTrack(noStop, "105")).toMatchObject({ stop: null, r: null });
		expect(positionTrack({ ...noStop, targetPrice: null }, null)).toBeNull();
	});
});
