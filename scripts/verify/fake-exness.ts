import { createHash, createPublicKey, verify } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { readPrivateKey } from "@/broker/exness-signature";
import { candlesOf, type PricePath, pathThrough } from "./fake-candles";

/** Test values only. The seed comes from a fixed text, so no key is in the repository. */
export const FAKE_API_KEY = "fake-exness-key-0001";
export const FAKE_PRIVATE_KEY = createHash("sha256")
	.update("jottrade fake exness key")
	.digest("hex");

type FakeDeal = {
	id: string;
	time: Date;
	type: string;
	position?: string;
	direction?: "buy" | "sell";
	symbol?: string;
	volume?: string;
	price?: string;
	profit?: string;
	commission?: string;
	stopLoss?: string;
	takeProfit?: string;
	reason?: string;
};
type FakePosition = {
	id: string;
	direction: "buy" | "sell";
	symbol: string;
	volume: string;
	price: string;
	time: Date;
};
export type FakeAccount = {
	id: string;
	name: string;
	currency: string;
	balance: string;
	deals: FakeDeal[];
	positions: FakePosition[];
	contracts: Record<string, { size: string; quote: string }>;
	/** The newest candle of an instrument. Without one, the answer has no candles. */
	quotes: Record<string, { bid: number; ask: number; time?: Date }>;
	/** The bid of an instrument over time. The ask is `spread` higher. Without one, Exness does not know the instrument. */
	paths: Record<string, { bid: PricePath; spread: number }>;
	/** Set to wait this long before each candle answer. */
	candleDelayMs?: number;
	/** Set to wait this long before each other answer. */
	answerDelayMs?: number;
	/** Set to answer only the candle requests with this Exness error. */
	candleFailure?: { status: number; name: string };
	/** Set to answer only the contract requests with this Exness error. */
	contractFailure?: { status: number; name: string };
	/** Set to answer every request with this Exness error. */
	failure?: { status: number; name: string };
};

const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
/** Small, so a normal test account needs more than one page. */
const PAGE_SIZE = 3;

class FakeError extends Error {
	constructor(
		readonly status: number,
		readonly code: string,
	) {
		super(code);
	}
}

function checkSignature(request: IncomingMessage) {
	const header = (name: string) => String(request.headers[name] ?? "");
	const data = Buffer.from(header("exn-data"), "base64url");
	const signed = JSON.parse(data.toString("utf8")) as Record<string, unknown>;
	if (header("exn-api-key") !== FAKE_API_KEY)
		throw new FakeError(401, "AUTH_INVALID_API_KEY");
	const isValid =
		request.method === "GET" &&
		signed.method === "GET" &&
		signed.path === request.url &&
		signed.api_key === FAKE_API_KEY &&
		String(signed.timestamp) === header("exn-timestamp") &&
		verify(
			null,
			data,
			createPublicKey(readPrivateKey(FAKE_PRIVATE_KEY)),
			Buffer.from(header("exn-sign"), "base64url"),
		);
	if (!isValid) throw new FakeError(401, "AUTH_INVALID_SIGNATURE");
}

function historyPage<T>(
	query: URLSearchParams,
	deals: FakeDeal[],
	toItem: (deal: FakeDeal) => T,
) {
	const cursor = query.get("cursor");
	const [from, to, start] = cursor
		? cursor.split("_").map(Number)
		: [
				Date.parse(query.get("from") ?? ""),
				Date.parse(query.get("to") ?? ""),
				0,
			];
	if (from < Date.now() - MAX_AGE_MS || to - from > MAX_AGE_MS)
		throw new FakeError(400, "HISTORY_RANGE_NOT_ALLOWED");
	// Newest first, so the sync must not depend on the order.
	const found = deals
		.filter((deal) => deal.time.getTime() >= from && deal.time.getTime() < to)
		.sort((a, b) => b.time.getTime() - a.time.getTime());
	const end = start + PAGE_SIZE;
	return {
		items: found.slice(start, end).map(toItem),
		has_more: end < found.length,
		...(end < found.length && { next_cursor: `${from}_${to}_${end}` }),
	};
}

const dealItem = (deal: FakeDeal) => ({
	event_time: deal.time.toISOString(),
	deal: {
		deal_id: deal.id,
		type: deal.type,
		...(deal.position && { order_id: deal.id, position_id: deal.position }),
		direction: deal.direction,
		instrument: deal.symbol,
		volume: deal.volume,
		price: deal.price,
		profit: { amount: deal.profit ?? "0" },
		commission: deal.commission ?? "0",
	},
});

const orderItem = (deal: FakeDeal) => ({
	event_time: deal.time.toISOString(),
	order: {
		order_id: deal.id,
		stop_loss_price: deal.stopLoss,
		take_profit_price: deal.takeProfit,
		reason: deal.reason,
	},
});

const accountInfo = (account: FakeAccount) => ({
	account_id: account.id,
	account_type: "Standard",
	account_name: account.name,
	is_demo: true,
	settings: { currency: account.currency, leverage: "200" },
});

const snapshot = (account: FakeAccount) => ({
	account_state: {
		balance: account.balance,
		equity: account.balance,
		used_margin: "0",
	},
	positions: account.positions.map((position) => ({
		position_id: position.id,
		direction: position.direction,
		instrument: position.symbol,
		volume: position.volume,
		open_price: position.price,
		create_time: position.time.toISOString(),
	})),
});

const MINUTE_MS = 60_000;
const TIMEFRAME_MINUTES: Record<string, number> = {
	M1: 1,
	M3: 3,
	M5: 5,
	M15: 15,
	M30: 30,
	H1: 60,
	H2: 120,
	H4: 240,
	D1: 1440,
	W1: 10_080,
};
const MAX_CANDLES = 1000;

function candleHistory(account: FakeAccount, query: URLSearchParams) {
	const from = Date.parse(query.get("from") ?? "");
	const to = Date.parse(query.get("to") ?? "");
	const size = TIMEFRAME_MINUTES[query.get("timeframe") ?? ""] * MINUTE_MS;
	const side = query.get("price_type");
	if (
		Number.isNaN(to - from) ||
		to <= from ||
		!size ||
		(side !== "bid" && side !== "ask")
	)
		throw new FakeError(400, "REQUEST_INVALID_PARAMETERS");
	if (to - from > MAX_CANDLES * size)
		throw new FakeError(400, "REQUEST_INVALID_COUNT");
	const known = account.paths[query.get("instrument") ?? ""];
	if (!known) throw new FakeError(404, "MARKET_INSTRUMENT_NOT_FOUND");
	const path: PricePath = (at) => {
		const bid = known.bid(at);
		return bid !== null && side === "ask" ? bid + known.spread : bid;
	};
	return {
		candles: candlesOf(path, size, from, to).map((one) => ({
			...one,
			time: new Date(one.time).toISOString(),
			volume: 1,
		})),
	};
}

function candles(account: FakeAccount, query: URLSearchParams) {
	if (account.candleFailure)
		throw new FakeError(
			account.candleFailure.status,
			account.candleFailure.name,
		);
	if (query.has("to")) return candleHistory(account, query);
	const isValid =
		query.get("timeframe") === "M1" &&
		query.get("price_type") === "both" &&
		query.get("count") === "-1" &&
		!Number.isNaN(Date.parse(query.get("from") ?? ""));
	if (!isValid) throw new FakeError(400, "REQUEST_INVALID_PARAMETERS");
	const quote = account.quotes[query.get("instrument") ?? ""];
	if (!quote) return { candles: [] };
	const side = (close: number) => ({
		open: close,
		high: close,
		low: close,
		close,
	});
	return {
		candles: [
			{
				time: (quote.time ?? new Date()).toISOString(),
				bid: side(quote.bid),
				ask: side(quote.ask),
				volume: 1,
			},
		],
	};
}

function answer(account: FakeAccount, url: URL) {
	if (url.pathname === "/v1/trading/access-point") {
		if (url.searchParams.get("account_id") !== account.id)
			throw new FakeError(404, "ACCOUNT_NOT_FOUND");
		return { access_point: url.origin };
	}
	const config = `/v1/configuration/accounts/${account.id}`;
	const history = `/v1/history/accounts/${account.id}`;
	const contract = url.pathname.match(/\/instruments\/([^/]+)\/conditions$/);
	if (contract) {
		if (account.contractFailure)
			throw new FakeError(
				account.contractFailure.status,
				account.contractFailure.name,
			);
		const { size, quote } = account.contracts[contract[1]];
		return { contract_size: size, quote_currency: quote };
	}
	switch (url.pathname) {
		case `${config}/account`:
			return accountInfo(account);
		case `${config}/instruments`:
			return { instruments: Object.keys(account.paths) };
		case `${config}/limits`:
			return { limits: { rest: { methods: [] } } };
		case `/v1/trading/accounts/${account.id}/snapshot`:
			return snapshot(account);
		case `/v1/market-data/accounts/${account.id}/candles`:
			return candles(account, url.searchParams);
		case `${history}/deals`:
			return historyPage(url.searchParams, account.deals, dealItem);
		case `${history}/orders`:
			return historyPage(
				url.searchParams,
				account.deals.filter((deal) => deal.position),
				orderItem,
			);
		default:
			throw new FakeError(404, "NOT_FOUND");
	}
}

/** A local Exness Trader API. It reads `account` on each request, so a test can change it. */
export async function startFakeExness(account: FakeAccount, port = 0) {
	const server = createServer((request, response) => {
		const delayMs = request.url?.includes("/candles")
			? account.candleDelayMs
			: account.answerDelayMs;
		const send = (status: number, body: object) =>
			setTimeout(
				() =>
					response
						.writeHead(status, { "content-type": "application/json" })
						.end(JSON.stringify(body)),
				delayMs ?? 0,
			);
		try {
			checkSignature(request);
			if (account.failure)
				throw new FakeError(account.failure.status, account.failure.name);
			const url = new URL(request.url ?? "/", `http://${request.headers.host}`);
			send(200, answer(account, url));
		} catch (error) {
			const { status, code } =
				error instanceof FakeError ? error : new FakeError(500, "INTERNAL");
			send(status, { error_message: code });
		}
	});
	await new Promise<void>((resolve) =>
		server.listen(port, "127.0.0.1", () => resolve()),
	);
	const address = server.address() as AddressInfo;
	return {
		url: `http://127.0.0.1:${address.port}`,
		stop: () => {
			server.closeAllConnections();
			server.close();
		},
	};
}

const HOUR_MS = 60 * 60 * 1000;

/** The account that e2e/broker.spec.ts connects: one deposit, two closed trades and an open one. */
export function sampleAccount(now = Date.now()): FakeAccount {
	const ago = (hours: number) => new Date(now - hours * HOUR_MS);
	return {
		id: "70000001",
		name: "Fake Standard",
		currency: "USD",
		balance: "1042.50",
		contracts: {
			EURUSD: { size: "100000", quote: "USD" },
			XAUUSD: { size: "100", quote: "USD" },
		},
		quotes: { EURUSD: { bid: 1.103, ask: 1.1032 } },
		// The first long leaves at 1.105 and the price then goes on to its target of 1.11.
		paths: {
			EURUSD: {
				spread: 0.0002,
				bid: pathThrough([
					[ago(74), 1.0985],
					[ago(72), 1.0998],
					[ago(70), 1.105],
					[ago(69), 1.1115],
					[ago(60), 1.104],
					[ago(5), 1.1018],
					[ago(0), 1.103],
				]),
			},
		},
		deals: [
			{ id: "1", time: ago(96), type: "balance", profit: "1000" },
			{
				id: "2",
				time: ago(72),
				type: "open",
				position: "9001",
				direction: "buy",
				symbol: "EURUSD",
				volume: "0.1",
				price: "1.1000",
				stopLoss: "1.0950",
				takeProfit: "1.1100",
			},
			{
				id: "3",
				time: ago(70),
				type: "close",
				position: "9001",
				direction: "sell",
				symbol: "EURUSD",
				volume: "0.1",
				price: "1.1050",
				profit: "50",
				reason: "tp",
			},
			{
				id: "4",
				time: ago(48),
				type: "open",
				position: "9002",
				direction: "sell",
				symbol: "XAUUSD",
				volume: "0.01",
				price: "2400",
			},
			{
				id: "5",
				time: ago(47),
				type: "close",
				position: "9002",
				direction: "buy",
				symbol: "XAUUSD",
				volume: "0.01",
				price: "2407.5",
				profit: "-7.50",
			},
			{
				id: "6",
				time: ago(5),
				type: "open",
				position: "9003",
				direction: "buy",
				symbol: "EURUSD",
				volume: "0.2",
				price: "1.1020",
				stopLoss: "1.1000",
			},
		],
		positions: [
			{
				id: "9003",
				direction: "buy",
				symbol: "EURUSD",
				volume: "0.2",
				price: "1.1020",
				time: ago(5),
			},
		],
	};
}
