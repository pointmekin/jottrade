// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createExnessClient } from "@/broker/exness-client";
import { readExnessPrices } from "@/broker/exness-prices";
import { PriceGap } from "@/lib/open-position";
import {
	FAKE_API_KEY,
	FAKE_PRIVATE_KEY,
	type FakeAccount,
	sampleAccount,
	startFakeExness,
} from "../../scripts/verify/fake-exness";

const KEY = { apiKey: FAKE_API_KEY, privateKey: FAKE_PRIVATE_KEY };
const long = (positionId: string, symbol: string) => ({
	positionId,
	direction: "buy",
	symbol,
	volume: "0.2",
	openPrice: "1.1020",
	time: "2026-12-24T10:00:00.000Z",
});

describe("Exness prices", () => {
	let account: FakeAccount;
	let exness: Awaited<ReturnType<typeof startFakeExness>>;
	const fetchSpy = vi.spyOn(globalThis, "fetch");
	const requests = (part: string) =>
		fetchSpy.mock.calls.filter(([url]) => String(url).includes(part)).length;
	beforeEach(async () => {
		account = sampleAccount();
		exness = await startFakeExness(account);
		vi.stubEnv("EXNESS_API_URL", exness.url);
		fetchSpy.mockClear();
	});
	afterEach(() => {
		exness.stop();
		vi.unstubAllEnvs();
		vi.useRealTimers();
	});

	it.each([
		{ status: 429, name: "REQUEST_RATE_LIMIT" },
		{ status: 503, name: "UNAVAILABLE" },
	])(
		"keeps the price after one failed contract request: $status",
		async (failure) => {
			account.contractFailure = failure;
			const client = createExnessClient(KEY, account.id);
			const [price] = await readExnessPrices(
				client,
				[long("1", "EURUSD")],
				"USD",
			);
			expect(price).toMatchObject({
				price: "1.103",
				floatingResult: null,
				gap: PriceGap.NoResult,
			});
			expect(requests("/conditions")).toBe(1);
		},
	);

	it.each([
		{ status: 404, name: "MARKET_NO_QUOTES" },
		{ status: 503, name: "UNAVAILABLE" },
	])(
		"does not ask for the server address again after a failed candle request: $status",
		async (failure) => {
			account.candleFailure = failure;
			const client = createExnessClient(KEY, account.id);
			await readExnessPrices(client, [long("1", "EURUSD")], "USD");
			await client.account();
			expect(requests("access-point")).toBe(1);
		},
	);

	it("starts no new instrument after 30 seconds", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const client = createExnessClient(KEY, account.id);
		const lastQuote = vi.fn(async () => {
			vi.setSystemTime(Date.now() + 31_000);
			return { time: "2026-12-24T12:00:00.000Z", bid: 1.103, ask: 1.1032 };
		});
		const prices = await readExnessPrices(
			{ ...client, lastQuote },
			[long("1", "EURUSD"), long("2", "XAUUSD")],
			"USD",
		);
		expect(lastQuote).toHaveBeenCalledOnce();
		expect(prices.map(({ gap }) => gap)).toEqual([null, PriceGap.NotReturned]);
	});
});
