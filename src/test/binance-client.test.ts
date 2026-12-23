// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBinanceClient } from "@/broker/binance-client";
import { BrokerError } from "@/broker/broker-error";
import { Broker } from "@/lib/broker";
import { connectBrokerSchema } from "@/lib/broker-connection";
import {
	FAKE_BINANCE_KEY,
	FAKE_BINANCE_SECRET,
	type FakeBinance,
	HOUR_MS,
	sampleBinance,
	startFakeBinance,
} from "../../scripts/verify/fake-binance";

const KEY = { apiKey: FAKE_BINANCE_KEY, privateKey: FAKE_BINANCE_SECRET };
const ago = (hours: number) => new Date(Date.now() - hours * HOUR_MS);
const lastMonth = () => ({ from: ago(30 * 24), to: new Date() });

describe("Binance client", () => {
	let account: FakeBinance;
	let binance: Awaited<ReturnType<typeof startFakeBinance>>;
	beforeEach(async () => {
		account = sampleBinance();
		binance = await startFakeBinance(account);
		vi.stubEnv("BINANCE_API_URL", binance.url);
	});
	afterEach(() => {
		binance.stop();
		vi.unstubAllEnvs();
		vi.unstubAllGlobals();
	});

	it("signs its requests and reads the account code", async () => {
		await expect(createBinanceClient(KEY).accountId()).resolves.toBe(
			"FakeAlias",
		);
	});

	it("reads every record when a week has more than one page", async () => {
		for (let index = 0; index < 1500; index++)
			account.book(
				new Date(ago(20).getTime() + index),
				"FUNDING_FEE",
				"-0.01",
				{ symbol: "BTCUSDT" },
			);
		const records = await createBinanceClient(KEY).income(lastMonth());
		expect(records).toHaveLength(account.income.length);
		// The IDs are larger than Number.MAX_SAFE_INTEGER.
		expect(new Set(records.map((item) => item.tranId))).toEqual(
			new Set(account.income.map((item) => item.tranId)),
		);
	});

	it("reads no trades for a symbol that Binance removed", async () => {
		account.delisted.add("ETHUSDT");
		await expect(
			createBinanceClient(KEY).fills("ETHUSDT", lastMonth()),
		).resolves.toEqual([]);
	});

	it.each([
		[{ ...KEY, apiKey: "a".repeat(64) }, /refused this API key/],
		[{ ...KEY, privateKey: "b".repeat(64) }, /secret key does not match/],
	])("names the problem of a wrong key", async (key, message) => {
		const error = await createBinanceClient(key)
			.accountId()
			.catch((cause: unknown) => cause);
		expect(error).toBeInstanceOf(BrokerError);
		expect(error).toMatchObject({
			isKeyProblem: true,
			message: expect.stringMatching(message),
		});
	});

	it.each([
		[503, 0, /did not answer/],
		[451, 0, /region of the JotTrade server/],
		[418, -1003, /limits how often/],
	])("does not blame the key for HTTP %i", async (status, code, message) => {
		account.failure = { status, code };
		await expect(createBinanceClient(KEY).accountId()).rejects.toMatchObject({
			isKeyProblem: false,
			message: expect.stringMatching(message),
		});
	});

	it("waits for the next minute before it uses all of the request weight", async () => {
		vi.useFakeTimers({ now: Date.parse("2026-10-01T00:00:58.000Z") });
		const times: number[] = [];
		vi.stubGlobal("fetch", async () => {
			times.push(Date.now());
			return Response.json([{ accountAlias: "A" }], {
				headers: { "x-mbx-used-weight-1m": "2000" },
			});
		});
		const client = createBinanceClient(KEY);
		const both = client.accountId().then(() => client.accountId());
		await vi.runAllTimersAsync();
		await both;
		vi.useRealTimers();
		expect(times[1] - times[0]).toBeGreaterThanOrEqual(2000);
	});
});

describe("Binance connection form", () => {
	const input = {
		broker: Broker.Binance,
		accountId: "",
		portfolioId: null,
		apiKey: KEY.apiKey,
	};
	it("accepts a secret key and not an Exness private key", () => {
		const isValid = (privateKey: string) =>
			connectBrokerSchema.safeParse({ ...input, privateKey }).success;
		expect(isValid(KEY.privateKey)).toBe(true);
		expect(isValid("-----BEGIN PRIVATE KEY-----")).toBe(false);
	});
});
