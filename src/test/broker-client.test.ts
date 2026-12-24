// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BrokerError } from "@/broker/broker-error";
import {
	credentialScope,
	decryptBrokerKey,
	encryptBrokerKey,
} from "@/broker/credentials";
import { createExnessClient } from "@/broker/exness-client";
import { Broker } from "@/lib/broker";
import { connectBrokerSchema, describeSync } from "@/lib/broker-connection";
import {
	FAKE_API_KEY,
	FAKE_PRIVATE_KEY,
	type FakeAccount,
	sampleAccount,
	startFakeExness,
} from "../../scripts/verify/fake-exness";

const KEY = { apiKey: FAKE_API_KEY, privateKey: FAKE_PRIVATE_KEY };

describe("broker key storage", () => {
	beforeEach(() => vi.stubEnv("BETTER_AUTH_SECRET", "a-secret-for-tests"));
	afterEach(() => vi.unstubAllEnvs());
	const scope = credentialScope("user-1", "70000001");

	it("hides the key and reads it back", () => {
		const stored = encryptBrokerKey(KEY, scope);
		expect(stored).not.toContain(KEY.apiKey);
		expect(stored).not.toBe(encryptBrokerKey(KEY, scope));
		expect(decryptBrokerKey(stored, scope)).toEqual(KEY);
	});

	it("does not read the key for another user, another account or another secret", () => {
		const stored = encryptBrokerKey(KEY, scope);
		expect(
			decryptBrokerKey(stored, credentialScope("user-2", "70000001")),
		).toBeNull();
		expect(
			decryptBrokerKey(stored, credentialScope("user-1", "70000002")),
		).toBeNull();
		vi.stubEnv("BETTER_AUTH_SECRET", "another-secret");
		expect(decryptBrokerKey(stored, scope)).toBeNull();
	});

	it("does not read a changed value", () => {
		const stored = encryptBrokerKey(KEY, scope);
		const flipped = stored.endsWith("A=") ? "B=" : "A=";
		expect(decryptBrokerKey(stored.slice(0, -2) + flipped, scope)).toBeNull();
		expect(decryptBrokerKey("v2.abc", scope)).toBeNull();
	});
});

describe("Exness client", () => {
	let account: FakeAccount;
	let exness: Awaited<ReturnType<typeof startFakeExness>>;
	beforeEach(async () => {
		account = sampleAccount();
		exness = await startFakeExness(account);
		vi.stubEnv("EXNESS_API_URL", exness.url);
	});
	afterEach(() => {
		exness.stop();
		vi.unstubAllEnvs();
		vi.unstubAllGlobals();
	});

	it("signs its requests and reads every page of the history", async () => {
		const client = createExnessClient(KEY, account.id);
		await expect(client.account()).resolves.toMatchObject({
			account_name: "Fake Standard",
			is_demo: true,
		});
		const ids: string[] = [];
		const range = { from: new Date(Date.now() - 1e9), to: new Date() };
		for await (const page of client.deals(range))
			ids.push(...page.items.map((item) => item.deal.deal_id));
		expect(ids.sort()).toEqual(["1", "2", "3", "4", "5", "6"]);
	});

	it("asks for the server address of an account once, because Exness limits that request", async () => {
		const fetchSpy = vi.spyOn(globalThis, "fetch");
		await createExnessClient(KEY, account.id).account();
		await createExnessClient(KEY, account.id).account();
		const paths = fetchSpy.mock.calls.map(([url]) => String(url));
		expect(paths.filter((url) => url.includes("access-point"))).toHaveLength(1);
		expect(paths).toHaveLength(3);
		fetchSpy.mockRestore();
	});

	it("waits and tries again when Exness limits a request", async () => {
		account.failure = { status: 429, name: "REQUEST_RATE_LIMIT" };
		const result = createExnessClient(KEY, account.id).account();
		setTimeout(() => {
			account.failure = undefined;
		}, 200);
		await expect(result).resolves.toMatchObject({ account_id: account.id });
	});

	it("reads the bid and the ask of the newest one-minute candle", async () => {
		const time = new Date("2026-12-24T12:00:00.000Z");
		account.quotes.EURUSD = { bid: 1.1, ask: 1.2, time };
		const client = createExnessClient(KEY, account.id);
		const quote = await client.lastQuote("EURUSD");
		expect(quote).toMatchObject({ bid: 1.1, ask: 1.2 });
		expect(new Date(quote?.time ?? "")).toEqual(time);
		await expect(client.lastQuote("GBPUSD")).resolves.toBeUndefined();
	});

	it("does not wait when Exness limits a candle request", async () => {
		account.candleFailure = { status: 429, name: "REQUEST_RATE_LIMIT" };
		const fetchSpy = vi.spyOn(globalThis, "fetch");
		await expect(
			createExnessClient(KEY, account.id).lastQuote("EURUSD"),
		).rejects.toBeInstanceOf(BrokerError);
		const candleRequests = fetchSpy.mock.calls.filter(([url]) =>
			String(url).includes("/candles"),
		);
		expect(candleRequests).toHaveLength(1);
		fetchSpy.mockRestore();
	});

	it.each([
		[{ ...KEY, apiKey: "some-other-key" }, /does not accept this API key/],
		[
			{ ...KEY, privateKey: "ab".repeat(32) },
			/private key does not match the API key/,
		],
	])("names the problem of a wrong key", async (key, message) => {
		const error = await createExnessClient(key, account.id)
			.account()
			.catch((cause: unknown) => cause);
		expect(error).toBeInstanceOf(BrokerError);
		expect(error).toMatchObject({
			isKeyProblem: true,
			message: expect.stringMatching(message),
		});
	});

	it("does not blame the key when Exness is down", async () => {
		account.failure = { status: 503, name: "UNAVAILABLE" };
		await expect(
			createExnessClient(KEY, account.id).account(),
		).rejects.toMatchObject({ isKeyProblem: false });
	});

	it("sends no signed request to a host that is not Exness", async () => {
		const fetchMock = vi.fn(async () =>
			Response.json({ access_point: "https://exness.com.evil.test" }),
		);
		vi.stubGlobal("fetch", fetchMock);
		await expect(createExnessClient(KEY, account.id).account()).rejects.toThrow(
			"unknown server address",
		);
		expect(fetchMock).toHaveBeenCalledOnce();
	});
});

describe("broker forms and messages", () => {
	it("accepts both key formats that Exness supports and no other", () => {
		const input = {
			broker: Broker.Exness,
			accountId: "123",
			portfolioId: null,
			apiKey: FAKE_API_KEY,
		};
		const isValid = (privateKey: string) =>
			connectBrokerSchema.safeParse({ ...input, privateKey }).success;
		expect(isValid("ab".repeat(64))).toBe(true);
		expect(
			isValid("-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----"),
		).toBe(true);
		expect(isValid("not a key")).toBe(false);
	});

	it("says what a sync changed", () => {
		const none = { trades: 0, accountEntries: 0, needsReview: 0 };
		expect(describeSync(none)).toBeNull();
		expect(describeSync({ ...none, trades: 1, accountEntries: 2 })).toBe(
			"Synced 1 trade and 2 account entries.",
		);
		expect(describeSync({ ...none, needsReview: 2 })).toBe(
			"2 records need your decision.",
		);
	});
});
