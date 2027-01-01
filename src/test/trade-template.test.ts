import { describe, expect, it } from "vitest";
import { InstrumentKind, QuantityUnit } from "@/lib/instruments";
import { calculateManualPnl } from "@/lib/pnl-context";
import {
	type Trade,
	TradeConfidence,
	TradeSide,
	TradeStatus,
} from "@/lib/trade";
import { calculateInitialRisk } from "@/lib/trade-risk";
import {
	describeTemplate,
	duplicateOf,
	filledParts,
	pickParts,
	startFromTemplate,
} from "@/lib/trade-template";

const trade: Trade = {
	id: 9,
	portfolioId: 1,
	symbol: "EURUSD",
	side: TradeSide.Short,
	status: TradeStatus.Closed,
	entryDate: new Date("2026-09-01T08:00:00Z"),
	exitDate: new Date("2026-09-01T09:00:00Z"),
	entryPrice: "1.1",
	targetPrice: "1.0",
	exitPrice: "1.05",
	quantity: "0.5",
	netPnl: "2500",
	returnPercent: "4",
	fees: "3",
	confidence: TradeConfidence.High,
	mistake: "FOMO",
	notes: "My words",
	importHash: "hash",
	brokerTicket: "77",
	brokerSource: "exness",
	screenshots: ["https://a.test/a.png"],
	reviewedAt: new Date(),
	setupId: 4,
	tags: [{ id: 3, name: "News", color: "gray" }],
};

describe("the copy of a trade", () => {
	it("has only the kind of trade", () => {
		expect(duplicateOf(trade)).toEqual({
			symbol: "EURUSD",
			side: TradeSide.Short,
			quantity: "0.5",
			setupId: 4,
			tagIds: [3],
		});
	});

	const contract = {
		market: InstrumentKind.Stock,
		sizeUnit: QuantityUnit.Shares,
		pointValue: "1",
		tickSize: "0.01",
		confirmedUnitQuoteCurrency: "USD",
	};
	const stock = {
		...trade,
		symbol: "AAPL",
		side: TradeSide.Long,
		entryPrice: "100",
		exitPrice: "110",
	};
	const input = {
		...contract,
		symbol: "AAPL",
		side: TradeSide.Long,
		entryDate: "2026-09-01T08:00:00Z",
		entryPrice: "100",
		quantity: "2",
		accountCurrency: "USD",
	};

	it("keeps the contract that the trader gave for a stock", () => {
		const { initialRiskSnapshot } = calculateInitialRisk(input);
		expect(duplicateOf({ ...stock, initialRiskSnapshot })).toMatchObject(
			contract,
		);
	});

	it("reads the contract of an older trade from its result", () => {
		const { pnlCalculationSnapshot } = calculateManualPnl({
			...input,
			exitPrice: "110",
		});
		expect(duplicateOf({ ...stock, pnlCalculationSnapshot })).toMatchObject({
			...contract,
			tickSize: "",
		});
	});

	it("leaves an unknown contract to the saved symbol", () => {
		const { initialRiskSnapshot } = calculateInitialRisk({
			...input,
			market: "",
			sizeUnit: "",
			pointValue: "",
			tickSize: "",
			confirmedUnitQuoteCurrency: "",
		});
		expect(duplicateOf({ ...stock, initialRiskSnapshot })).not.toHaveProperty(
			"pointValue",
		);
	});
});

describe("starting from a template", () => {
	const gold = { symbol: "XAUUSD", side: TradeSide.Long, quantity: "0.1" };
	const stock = {
		symbol: "AAPL",
		pointValue: "1",
		confirmedUnitQuoteCurrency: "USD",
		initialStopPrice: "90",
	};

	it("fills an empty form and replaces nothing", () => {
		expect(
			startFromTemplate({ symbol: "", side: TradeSide.Long }, {}, gold),
		).toEqual({ values: gold, replaced: [] });
	});

	it("keeps what the trader typed outside the template", () => {
		const { values, replaced } = startFromTemplate(
			{ side: TradeSide.Long, entryPrice: "4000", notes: "Mine" },
			{},
			gold,
		);
		expect(values).toMatchObject({
			...gold,
			entryPrice: "4000",
			notes: "Mine",
		});
		expect(replaced).toEqual([]);
	});

	it("names what it replaces", () => {
		const { replaced } = startFromTemplate(
			{ symbol: "EURUSD", side: TradeSide.Short, quantity: "0.1" },
			{},
			gold,
		);
		expect(replaced).toEqual(["symbol", "side"]);
	});

	it("takes the other template out without a question", () => {
		const { values, replaced } = startFromTemplate(
			{ ...stock, side: TradeSide.Long },
			stock,
			gold,
		);
		expect(replaced).toEqual([]);
		expect(values).toEqual(gold);
	});

	it("goes back to an empty form, with the typed values", () => {
		const { values } = startFromTemplate(
			{ ...gold, entryPrice: "4000" },
			gold,
			{},
		);
		expect(values).toEqual({ entryPrice: "4000" });
	});

	it("has no value of a part that the trader leaves out", () => {
		const names = new Set(filledParts(stock).map(({ name }) => name));
		names.delete("symbol");
		expect(pickParts(stock, names)).toEqual({ initialStopPrice: "90" });
	});

	it("says in one line what is in it", () => {
		expect(describeTemplate({ ...gold, setupId: 1, tagIds: [2] })).toBe(
			"XAUUSD, Long, size 0.1, with strategy and tags",
		);
		expect(describeTemplate({ notes: "Plan" })).toBe("With note");
	});
});
