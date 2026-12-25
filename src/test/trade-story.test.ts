import { describe, expect, it } from "vitest";
import { JournalView } from "@/lib/journal-search";
import { PeriodPreset } from "@/lib/period";
import { type Trade, TradeSide, TradeStatus } from "@/lib/trade";
import { toTradeListSearch, tradeListOf } from "@/lib/trade-list";
import {
	exitSentence,
	heldText,
	PriceLevelKind,
	planDistances,
	planSentence,
	priceLevels,
	rText,
	spreadLabels,
} from "@/lib/trade-story";
import { tradeTimeText } from "@/lib/trade-time";
import { deviceClock } from "@/lib/trading-day";

const long: Trade = {
	id: 1,
	symbol: "EURUSD",
	side: TradeSide.Long,
	status: TradeStatus.Closed,
	entryDate: new Date(2026, 8, 1, 8, 0),
	exitDate: new Date(2026, 8, 1, 9, 30),
	entryPrice: "100",
	exitPrice: "106",
	quantity: "1",
	netPnl: "6",
	returnPercent: "6",
	initialStopPrice: "90",
	managementStopPrice: "90",
	targetPrice: "110",
};
const short: Trade = {
	...long,
	side: TradeSide.Short,
	initialStopPrice: "110",
	managementStopPrice: "110",
	targetPrice: "90",
};

describe("the sentence on the exit", () => {
	it.each([
		[{}, "You closed 60% of the way to your target."],
		[{ exitPrice: "110.0" }, "You closed at your target."],
		[{ exitPrice: "112" }, "You closed past your target."],
		[
			{ exitPrice: "100.05" },
			"You closed less than 1% of the way to your target.",
		],
		[{ exitPrice: "90" }, "You closed at your stop."],
		[{ exitPrice: "95" }, "You closed 50% of the way to your stop."],
		[{ exitPrice: "88" }, "You closed past your stop."],
		[{ exitPrice: "100" }, "You closed at your entry price."],
		[
			{ exitPrice: "101", managementStopPrice: "101" },
			"You closed at your moved stop.",
		],
		[
			{ executionCount: 3 },
			"On average, you closed 60% of the way to your target.",
		],
		[{ targetPrice: null }, "Price moved 6.00% your way."],
		[
			{ exitPrice: "95", initialStopPrice: null, managementStopPrice: null },
			"Price moved 5.00% against you.",
		],
	])("for %o", (changes, sentence) => {
		expect(exitSentence({ ...long, ...changes })).toBe(sentence);
	});

	it("reads a short in its own direction", () => {
		expect(exitSentence({ ...short, exitPrice: "94" })).toBe(
			"You closed 60% of the way to your target.",
		);
		expect(exitSentence({ ...short, exitPrice: "105" })).toBe(
			"You closed 50% of the way to your stop.",
		);
	});

	it("believes the broker when an order filled at another price", () => {
		const notes = "Ticket: 1 | Reason: sl";
		expect(exitSentence({ ...long, exitPrice: "95.1", notes })).toBe(
			"Your stop closed this trade.",
		);
		expect(
			exitSentence({ ...long, exitPrice: "95.1", notes: "sl was hit" }),
		).not.toContain("Your stop closed");
	});

	it("says nothing without an exit, also when an open trade holds an exit price", () => {
		expect(exitSentence({ ...long, exitPrice: null })).toBeNull();
		expect(exitSentence({ ...long, status: TradeStatus.Open })).toBeNull();
	});

	it("ignores a stop and a target on the wrong side of the entry", () => {
		const wrong = { ...long, initialStopPrice: "103", targetPrice: "95" };
		expect(planDistances(wrong)).toMatchObject({
			toStop: null,
			toTarget: null,
		});
		expect(exitSentence(wrong)).toBe("Price moved 6.00% your way.");
	});
});

describe("price levels", () => {
	it("go from high to low, and equal prices share one level", () => {
		const levels = priceLevels({ ...long, exitPrice: "110.00" });
		expect(levels.map((level) => level.kinds)).toEqual([
			[PriceLevelKind.Target, PriceLevelKind.Exit],
			[PriceLevelKind.Entry],
			[PriceLevelKind.Stop],
		]);
	});

	it("show the last price and a moved stop, and no exit, for an open trade", () => {
		const open = {
			...long,
			status: TradeStatus.Open,
			managementStopPrice: "100",
		};
		expect(priceLevels(open, "104").map((level) => level.kinds)).toEqual([
			[PriceLevelKind.Target],
			[PriceLevelKind.Now],
			[PriceLevelKind.MovedStop, PriceLevelKind.Entry],
			[PriceLevelKind.Stop],
		]);
	});

	it("leave out a price that is not recorded", () => {
		const bare = {
			...long,
			status: TradeStatus.Pending,
			initialStopPrice: null,
			managementStopPrice: null,
			targetPrice: "",
		};
		expect(priceLevels(bare)).toHaveLength(1);
		expect(planSentence(bare)).toBe("No stop or target recorded.");
		expect(planSentence({ ...bare, targetPrice: "110" })).toBe(
			"No stop recorded.",
		);
	});

	it("keep their labels apart and inside the chart", () => {
		expect(spreadLabels([20, 22, 230], 34, 236)).toEqual([20, 54, 230]);
		expect(spreadLabels([200, 230, 236], 34, 236)).toEqual([168, 202, 236]);
	});
});

describe("figures", () => {
	it("R has a sign and one decimal, and zero has no sign", () => {
		expect([1.84, -0.96, 0.04].map(rText)).toEqual(["+1.8R", "-1.0R", "0.0R"]);
	});

	it.each([
		[30_000, "Under 1 min"],
		[42 * 60_000, "42 min"],
		[120 * 60_000, "2 h"],
		[132 * 60_000, "2 h 12 min"],
		[76 * 3_600_000, "3 d 4 h"],
		[-1, null],
	])("a trade held for %i ms", (ms, text) => {
		expect(heldText(new Date(0), new Date(ms))).toBe(text);
	});

	it("names the time of each state", () => {
		expect(tradeTimeText(long, deviceClock().timeZone)).toMatch(
			/^Tue Sep 1.*, 08:00 to 09:30$/,
		);
		expect(
			tradeTimeText(
				{ ...long, status: TradeStatus.Open },
				deviceClock().timeZone,
			),
		).toMatch(/^Open since Tue Sep 1/);
		expect(
			tradeTimeText(
				{ ...long, status: TradeStatus.Pending },
				deviceClock().timeZone,
			),
		).toMatch(/^Pending since Tue Sep 1/);
		expect(
			tradeTimeText(
				{ ...long, exitDate: new Date(2026, 8, 3, 9, 30) },
				deviceClock().timeZone,
			),
		).toMatch(/to Thu Sep 3.*, 09:30$/);
	});
});

describe("the list of a trade", () => {
	it("is empty for a direct link, also with params that are not of a list", () => {
		expect(tradeListOf({})).toBeNull();
		expect(tradeListOf({ utm: "mail" } as never)).toBeNull();
	});

	it("keeps the filters, the order and the days as the list wrote them", () => {
		const search = {
			symbol: "EURUSD",
			period: PeriodPreset.LastMonth,
			view: JournalView.Trades,
			sort: "netPnl",
			dir: "asc",
			page: 3,
		} as const;
		expect(tradeListOf(search)).toMatchObject(search);
	});

	it("does not carry the request to open Log trade", () => {
		expect(toTradeListSearch({ intent: "log", symbol: "EURUSD" })).toEqual({
			intent: undefined,
			symbol: "EURUSD",
		});
	});
});
