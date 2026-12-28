import { describe, expect, it } from "vitest";
import {
	ContractSource,
	type ContractValues,
	contractDefaults,
	contractPatch,
	contractSource,
	describeContract,
	type SavedSymbol,
	saveSymbolSchema,
	tickHint,
	toSavedSymbol,
} from "@/lib/contract";
import { InstrumentKind, QuantityUnit } from "@/lib/instruments";
import { unitOf } from "@/lib/log-trade";
import { toOpenRisk } from "@/lib/open-risk";
import { calculateManualPnl } from "@/lib/pnl-context";
import { suggestSize } from "@/lib/suggested-size";
import { TradeSide } from "@/lib/trade";
import type { TradeCaptureValues } from "@/lib/trade-capture";
import { calculateInitialRisk } from "@/lib/trade-risk";
import {
	manualPnlForUpdate,
	type StoredTrade,
	unitOfTrade,
} from "@/lib/trade-update";

const savedOf = (over: Partial<SavedSymbol> = {}): SavedSymbol => ({
	id: 1,
	symbol: "AAPL",
	market: InstrumentKind.Stock,
	sizeUnit: QuantityUnit.Shares,
	pointValue: "1",
	tickSize: "0.01",
	quoteCurrency: "USD",
	...over,
});
const cheapES = savedOf({
	symbol: "ES",
	market: InstrumentKind.Cfd,
	sizeUnit: QuantityUnit.Lots,
	pointValue: "10",
	tickSize: null,
});
const captureOf = (
	over: Partial<TradeCaptureValues> = {},
): TradeCaptureValues => ({
	symbol: "ES",
	side: TradeSide.Long,
	entryDate: "2026-10-01T10:00",
	entryPrice: "6800",
	quantity: "2",
	targetPrice: "",
	...over,
});

describe("the contract of a new trade", () => {
	it("starts with the saved symbol, then the built-in list, then nothing", () => {
		expect(contractDefaults("ES", [cheapES]).pointValue).toBe("10");
		expect(contractDefaults("ES", []).pointValue).toBe("50");
		expect(contractDefaults("es ", [cheapES]).pointValue).toBe("10");
		expect(contractDefaults("/ES", [cheapES]).pointValue).toBe("50");
		expect(contractDefaults("AAPL", [])).toEqual(contractDefaults(""));
		expect(contractDefaults("EURUSD", [savedOf({ symbol: "EURUSD" })])).toEqual(
			contractDefaults(""),
		);
	});

	it("says which one the form uses", () => {
		const start = contractDefaults("ES", []);
		expect(contractSource("ES", start, [])).toBe(ContractSource.BuiltIn);
		expect(contractSource("ES", start, [cheapES])).toBe(ContractSource.Trade);
		expect(
			contractSource("ES", contractDefaults("ES", [cheapES]), [cheapES]),
		).toBe(ContractSource.Saved);
		expect(contractSource("ES", { ...start, pointValue: "1" }, [])).toBe(
			ContractSource.Trade,
		);
		expect(contractSource("AAPL", {}, [])).toBe(ContractSource.None);
	});

	it("compares numbers by value, and a blank point value is 1", () => {
		const values: ContractValues = {
			market: InstrumentKind.Stock,
			pointValue: "",
			tickSize: "0.010",
			confirmedUnitQuoteCurrency: "usd",
		};
		expect(contractSource("AAPL", values, [savedOf()])).toBe(
			ContractSource.Saved,
		);
	});

	it("fills and clears its own values while the symbol is typed", () => {
		const blank = contractDefaults("");
		const future = contractDefaults("ES");
		expect(contractPatch(blank, blank, future)).toEqual(future);
		expect(contractPatch(future, future, blank)).toEqual(blank);
	});

	it("keeps a value that the trader typed", () => {
		const typed = { ...contractDefaults("ES"), pointValue: "1" };
		expect(
			contractPatch(typed, contractDefaults("ES"), contractDefaults("NQ")),
		).toEqual({});
	});

	it("offers a contract only when every fact is right", () => {
		const values = { confirmedUnitQuoteCurrency: "USD" };
		expect(toSavedSymbol("AAPL", values)).toMatchObject({
			market: InstrumentKind.Unit,
			sizeUnit: QuantityUnit.Units,
			pointValue: "1",
		});
		expect(toSavedSymbol("AAPL", {})).toBeNull();
		expect(toSavedSymbol("AAPL", { ...values, tickSize: "0" })).toBeNull();
		expect(toSavedSymbol("EURUSD", values)).toBeNull();
		expect(
			saveSymbolSchema.parse({
				...toSavedSymbol("AAPL", values),
				symbol: " aapl ",
			}).symbol,
		).toBe("AAPL");
	});

	it("describes the contract in one line", () => {
		expect(describeContract(contractDefaults("6J"))).toBe(
			"Future, 12,500,000 USD a point, in contracts",
		);
		expect(describeContract({ market: InstrumentKind.Cfd })).toBe(
			"CFD, in lots",
		);
	});
});

describe("the size label", () => {
	it.each([
		["AAPL", InstrumentKind.Stock, "shares"],
		["US500", InstrumentKind.Index, "contracts"],
		["GER40", InstrumentKind.Cfd, "lots"],
		["FDAXZ6", InstrumentKind.Future, "contracts"],
		["EURUSD", "", "lots"],
		["EURUSD", InstrumentKind.Stock, "lots"],
		["DOGE", "", "units"],
	] as const)("%s as %s is in %s", (symbol, market, unit) => {
		expect(unitOf({ symbol, market })).toBe(unit);
		const { initialRiskSnapshot } = calculateInitialRisk({
			...captureOf({ symbol, market }),
			accountCurrency: "USD",
		});
		expect(unitOfTrade({ symbol, initialRiskSnapshot })).toBe(unit);
	});

	it("uses the unit that the trader chose", () => {
		const market = InstrumentKind.Cfd;
		const sizeUnit = QuantityUnit.Contracts;
		expect(unitOf({ symbol: "GER40", market, sizeUnit })).toBe("contracts");
	});

	it("keeps the unit when the trade closes, and on Home", () => {
		const values = captureOf(contractDefaults("ES"));
		const plan = calculateInitialRisk({ ...values, accountCurrency: "USD" });
		const trade = {
			...values,
			id: 1,
			importHash: null,
			entryDate: new Date("2026-10-01T10:00:00Z"),
			initialRiskSnapshot: plan.initialRiskSnapshot,
		} as unknown as StoredTrade;
		const change = { exitPrice: "6810", exitDate: "2026-10-01T12:00:00Z" };
		expect(manualPnlForUpdate(trade, change, "USD")).toMatchObject({
			netPnl: "1000.00",
			pnlCalculationSnapshot: {
				instrumentKind: InstrumentKind.Future,
				quantityUnit: QuantityUnit.Contracts,
			},
		});
		expect(
			toOpenRisk(trade as unknown as Parameters<typeof toOpenRisk>[0], "USD")
				.unit,
		).toBe("contracts");
	});

	it("keeps the quote currency when an open trade with a point value of 1 closes", () => {
		const values = {
			...captureOf({
				market: InstrumentKind.Cfd,
				pointValue: "1",
				confirmedUnitQuoteCurrency: "EUR",
			}),
			symbol: "GER40",
			entryQuoteToAccountRate: "1.1",
		};
		const plan = calculateInitialRisk({ ...values, accountCurrency: "USD" });
		const trade = {
			...values,
			importHash: null,
			entryDate: new Date("2026-10-01T10:00:00Z"),
			initialRiskSnapshot: plan.initialRiskSnapshot,
		} as unknown as StoredTrade;
		const change = { exitPrice: "6900", exitDate: "2026-10-01T12:00:00Z" };
		expect(() => manualPnlForUpdate(trade, change, "USD")).toThrow(
			"exit FX rate from EUR to USD",
		);
		const rated = { ...change, exitQuoteToAccountRate: "1.2" };
		expect(manualPnlForUpdate(trade, rated, "USD")).toMatchObject({
			netPnl: "240.00",
		});
	});

	it("keeps the words of a trade from before the markets", () => {
		const old = calculateManualPnl({
			...captureOf(),
			exitPrice: "6810",
			accountCurrency: "USD",
			pointValue: "50",
		});
		expect(old.pnlCalculationSnapshot).toMatchObject({
			instrumentKind: "UNIT",
			quantityUnit: "UNITS",
		});
	});
});

describe("the suggested size", () => {
	const context = {
		currency: "USD",
		version: {
			version: 1,
			timezone: "UTC",
			dayEndsAt: 0,
			effectiveFrom: new Date(0),
			rules: { v: 1 as const, maxTradeRiskAmount: "125" },
		},
		dayKey: "2026-10-01",
		realizedPnl: 0,
		missingPnlCount: 0,
		enteredCount: 0,
		dayStartBalance: 10_000,
		recentClosed: [],
	};
	it.each([
		[InstrumentKind.Future, "", "1"],
		[InstrumentKind.Cfd, "", "1.25"],
		["", "", "1"],
	] as const)("of a %s contract", (market, sizeUnit, size) => {
		const values = captureOf({
			market,
			sizeUnit,
			initialStopPrice: "6790",
			pointValue: "10",
			confirmedUnitQuoteCurrency: "USD",
		});
		expect(suggestSize(values, context, [])).toEqual({ size });
	});
});

describe("the hint for a price between two ticks", () => {
	it("names each price that is between two steps", () => {
		const values = captureOf({
			entryPrice: "6800.10",
			initialStopPrice: "6790.25",
			exitPrice: "6810.6",
			tickSize: "0.25",
		});
		expect(tickHint(values)).toBe(
			"ES moves in steps of 0.25. Check the entry and the exit.",
		);
	});

	// Each of these has a remainder in floating point.
	it.each([
		["0.3", "0.1"],
		["1.1", "0.01"],
		["1.17355", "0.00005"],
		["0.0067125", "0.0000005"],
		["110.015625", "0.015625"],
		["123456789012345678901234567890.01", "0.01"],
	])("has no hint for %s in steps of %s", (entryPrice, tickSize) => {
		expect(tickHint(captureOf({ entryPrice, tickSize }))).toBeNull();
	});

	it("sees a small distance from a step in a long number", () => {
		const entryPrice = "123456789012345678901234567890.011";
		expect(
			tickHint(captureOf({ entryPrice, tickSize: "0.01" })),
		).not.toBeNull();
	});

	it("has no hint without a usable price or step", () => {
		for (const over of [
			{ tickSize: "" },
			{ tickSize: "0" },
			{ tickSize: "x" },
			{ tickSize: "0.25", entryPrice: "68x" },
			{ tickSize: "0.25", symbol: "EURUSD", entryPrice: "1.1" },
		])
			expect(tickHint(captureOf(over))).toBeNull();
	});
});
