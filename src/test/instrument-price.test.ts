import { describe, expect, it } from "vitest";
import { formatInstrumentPrice } from "@/lib/instrument-price";

describe("formatInstrumentPrice", () => {
	it.each([
		["EURUSD", "1.17344", "1.17344 USD"],
		["EURUSD", "1.0975", "1.09750 USD"],
		["EURUSD", "1.095867", "1.09587 USD"],
		["EUR/USDm", "1.1", "1.10000 USD"],
		["USDJPY", "149.501", "149.501 JPY"],
		["USDJPY", "149.5", "149.500 JPY"],
		["XAUUSDM", "4083.2529999999997", "4,083.253 USD"],
		["BTCUSD", "64250.123456", "64,250.12"],
		["AAPL", "182.5", "182.50"],
		["AAPL", "100", "100"],
		["ETHUSDT", "2.34567", "2.3457 USD"],
		["PENNY", "2.34567", "2.3457"],
		["PENNY", "0.5", "0.50"],
		["UNKNOWN", "0", "0"],
	])("rounds %s %s for its instrument", (symbol, value, expected) => {
		expect(formatInstrumentPrice(value, symbol)).toBe(expected);
	});

	it.each([
		["0.0001", "0.0001"],
		["0.00015", "0.00015"],
		["1.5e-7", "0.00000015"],
		["0.000000000000123456789", "0.0000000000001235"],
	])("keeps four digits of the small price %s", (value, expected) => {
		expect(formatInstrumentPrice(value, "PENNY")).toBe(expected);
	});

	it("keeps two forex prices a tenth of a pip apart different", () => {
		expect(formatInstrumentPrice("1.17344", "EURUSD")).not.toBe(
			formatInstrumentPrice("1.17345", "EURUSD"),
		);
	});

	it.each([null, undefined, "", " ", "NaN", "Infinity", "invalid"])(
		"keeps %s unavailable",
		(value) => expect(formatInstrumentPrice(value, "EURUSD")).toBe("—"),
	);
});
