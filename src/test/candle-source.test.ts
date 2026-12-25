// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readBinanceCandles } from "@/broker/binance-client";
import { BrokerErrorCause } from "@/broker/broker-error";
import { createExnessClient, findInstrument } from "@/broker/exness-client";
import {
	type FakeBinance,
	sampleBinance,
	startFakeBinance,
} from "../../scripts/verify/fake-binance";
import {
	FAKE_API_KEY,
	FAKE_PRIVATE_KEY,
	type FakeAccount,
	sampleAccount,
	startFakeExness,
} from "../../scripts/verify/fake-exness";

const KEY = { apiKey: FAKE_API_KEY, privateKey: FAKE_PRIVATE_KEY };
const MINUTE_MS = 60_000;
const hour = Math.floor(Date.now() / 3_600_000) * 3_600_000;
const range = {
	from: new Date(hour - 70 * 3_600_000),
	to: new Date(hour - 70 * 3_600_000 + 10 * MINUTE_MS),
};
const fetchSpy = vi.spyOn(globalThis, "fetch");
beforeEach(() => {
	fetchSpy.mockClear();
});
afterEach(() => {
	vi.unstubAllEnvs();
	vi.useRealTimers();
});

describe("the name of an instrument at Exness", () => {
	it.each([
		["EURUSDM", ["EURUSD", "EURUSDm"], "EURUSDm"],
		["EURUSDM", ["XAUUSD", "EURUSD"], "EURUSD"],
		["EURUSD", ["EURUSDm"], "EURUSDm"],
		["XAUUSD", ["XAUUSD247", "XAUUSD"], "XAUUSD"],
		["IBM", ["IBMm"], "IBMm"],
		["DXYM", ["EURUSD"], undefined],
	])("%s in %j is %s", (symbol, names, name) => {
		expect(findInstrument(names, symbol)).toBe(name);
	});
});

describe("Exness candles", () => {
	let account: FakeAccount;
	let exness: Awaited<ReturnType<typeof startFakeExness>>;
	beforeEach(async () => {
		account = sampleAccount();
		exness = await startFakeExness(account);
		vi.stubEnv("EXNESS_API_URL", exness.url);
	});
	afterEach(() => exness.stop());
	const read = (price: "bid" | "ask", symbol = "EURUSD") =>
		createExnessClient(KEY, account.id).candles(
			symbol,
			{ timeframe: "M1", price },
			range,
		);

	it("reads the bid or the ask, from the start until before the end", async () => {
		const bid = await read("bid");
		const ask = await read("ask");
		expect(bid).toHaveLength(10);
		expect(bid[0].time).toBe(range.from.toISOString());
		expect(ask[0].high - bid[0].high).toBeCloseTo(0.0002, 6);
	});

	it("asks once after a rate limit, and does not wait", async () => {
		account.candleFailure = { status: 429, name: "REQUEST_RATE_LIMIT" };
		await expect(read("bid")).rejects.toMatchObject({
			reason: BrokerErrorCause.RateLimit,
		});
		const asked = fetchSpy.mock.calls.filter(([url]) =>
			String(url).includes("/candles"),
		);
		expect(asked).toHaveLength(1);
	});

	it("says when Exness does not know the instrument", async () => {
		await expect(read("bid", "NOPE")).rejects.toMatchObject({
			reason: BrokerErrorCause.NoData,
		});
	});
});

describe("Exness answers with status 503", () => {
	it.each([
		["MARKET_NO_QUOTES", BrokerErrorCause.NoData],
		["SYSTEM_TEMPORARY_UNAVAILABLE", null],
	])("reads %s as the cause %s", async (name, reason) => {
		const account = sampleAccount();
		account.candleFailure = { status: 503, name };
		const exness = await startFakeExness(account);
		vi.stubEnv("EXNESS_API_URL", exness.url);
		await expect(
			createExnessClient(KEY, account.id).candles(
				"EURUSD",
				{ timeframe: "M1", price: "bid" },
				range,
			),
		).rejects.toMatchObject({ reason });
		exness.stop();
	});
});

describe("Binance candles", () => {
	let account: FakeBinance;
	let binance: Awaited<ReturnType<typeof startFakeBinance>>;
	beforeEach(async () => {
		account = sampleBinance();
		binance = await startFakeBinance(account);
		vi.stubEnv("BINANCE_API_URL", binance.url);
	});
	afterEach(() => binance.stop());

	it("reads public prices without a key or a signature", async () => {
		const candles = await readBinanceCandles("BTCUSDT", "1m", range);
		expect(candles).toHaveLength(10);
		expect(candles[0][0]).toBe(range.from.getTime());
		const [[url, init]] = fetchSpy.mock.calls;
		expect(String(url)).not.toMatch(/signature|timestamp|recvWindow/);
		expect(Object.keys(init?.headers ?? {})).toEqual(["User-Agent"]);
	});

	it("says when Binance does not know the symbol", async () => {
		await expect(
			readBinanceCandles("NOPEUSDT", "1m", range),
		).rejects.toMatchObject({ reason: BrokerErrorCause.NoData });
	});

	it("sends nothing for a minute after a rate limit", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		account.candleFailure = { status: 429, code: -1003 };
		const read = () => readBinanceCandles("BTCUSDT", "1m", range);
		await expect(read()).rejects.toMatchObject({
			reason: BrokerErrorCause.RateLimit,
		});
		account.candleFailure = undefined;
		await expect(read()).rejects.toMatchObject({
			reason: BrokerErrorCause.RateLimit,
		});
		expect(fetchSpy).toHaveBeenCalledTimes(1);
		vi.setSystemTime(Date.now() + MINUTE_MS + 1);
		expect(await read()).toHaveLength(10);
	});
});
