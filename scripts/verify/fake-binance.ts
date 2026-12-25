import { createHash, createHmac } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import Decimal from "decimal.js";
import { candlesOf, type PricePath, pathThrough } from "./fake-candles";

/** Test values only. They come from fixed texts, so no key is in the repository. */
const fakeKey = (text: string) =>
	createHash("sha256").update(text).digest("hex");
export const FAKE_BINANCE_KEY = fakeKey("jottrade fake binance key");
export const FAKE_BINANCE_SECRET = fakeKey("jottrade fake binance secret");

export const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const BNB_PRICE = "500";
/** Larger than a JavaScript number can hold exactly, as some IDs at Binance are. */
const FIRST_TRANSACTION = 9_007_199_254_740_993n;

type Fill = {
	id: number;
	symbol: string;
	side: "BUY" | "SELL";
	positionSide: string;
	price: string;
	qty: string;
	realizedPnl: string;
	marginAsset: string;
	time: number;
};
type Income = {
	symbol: string;
	incomeType: string;
	income: string;
	asset: string;
	time: number;
	tranId: string;
	tradeId: string;
};
type Position = { amount: Decimal; entryPrice: Decimal };
type Order = {
	at: Date;
	symbol: string;
	/** Positive to buy, negative to sell. */
	quantity: number;
	price: number;
	fee?: number;
	feeAsset?: string;
	positionSide?: string;
};

/** A small futures account. It keeps its own positions and wallet, so a test can compare them with the journal. */
export class FakeBinance {
	alias = "FakeAlias";
	fills: Fill[] = [];
	income: Income[] = [];
	wallet = new Map<string, Decimal>();
	/** Set to answer every request with this error. */
	failure?: { status: number; code: number };
	/** Set to answer only the public candle requests with this error. */
	candleFailure?: { status: number; code: number };
	/** The last price of a symbol over time. */
	paths: Record<string, PricePath> = {};
	/** Symbols that Binance removed: it answers "Invalid symbol" for them. */
	delisted = new Set<string>();
	/** The mark price of a symbol, by default its entry price. Null leaves the price out of the answer. */
	marks = new Map<string, string | null>();
	private positions = new Map<string, Position>();
	private transaction = FIRST_TRANSACTION;

	book(
		at: Date,
		incomeType: string,
		amount: Decimal.Value,
		{ symbol = "", asset = "USDT", tradeId = "" } = {},
	) {
		const value = new Decimal(amount);
		this.wallet.set(asset, value.plus(this.wallet.get(asset) ?? 0));
		this.income.push({
			symbol,
			incomeType,
			income: value.toFixed(8),
			asset,
			time: at.getTime(),
			tranId: String(this.transaction++),
			tradeId,
		});
	}

	trade(order: Order) {
		const { at, symbol, price, positionSide = "BOTH", feeAsset } = order;
		const key = `${symbol}:${positionSide}`;
		const quantity = new Decimal(order.quantity);
		const position = this.positions.get(key) ?? {
			amount: new Decimal(0),
			entryPrice: new Decimal(0),
		};
		const isReducing =
			!position.amount.isZero() && quantity.gt(0) !== position.amount.gt(0);
		const closed = isReducing
			? Decimal.min(quantity.abs(), position.amount.abs())
			: new Decimal(0);
		const realized = new Decimal(price)
			.minus(position.entryPrice)
			.times(closed)
			.times(position.amount.gt(0) ? 1 : -1);
		const amount = position.amount.plus(quantity);
		const isReversed = isReducing && closed.lt(quantity.abs());
		let { entryPrice } = position;
		if (isReversed) entryPrice = new Decimal(price);
		else if (!isReducing)
			entryPrice = position.entryPrice
				.times(position.amount)
				.plus(quantity.times(price))
				.div(amount);
		this.positions.set(key, { amount, entryPrice });
		const id = 5000 + this.fills.length;
		this.fills.push({
			id,
			symbol,
			side: quantity.gt(0) ? "BUY" : "SELL",
			positionSide,
			price: String(price),
			qty: quantity.abs().toFixed(),
			realizedPnl: realized.toFixed(8),
			marginAsset: "USDT",
			time: at.getTime(),
		});
		const source = { symbol, tradeId: String(id) };
		if (!realized.isZero()) this.book(at, "REALIZED_PNL", realized, source);
		if (order.fee)
			this.book(at, "COMMISSION", -order.fee, {
				...source,
				...(feeAsset && { asset: feeAsset }),
			});
		return id;
	}

	get openPositions() {
		return [...this.positions]
			.filter(([, position]) => !position.amount.isZero())
			.map(([key, { amount, entryPrice }]) => {
				const [symbol, positionSide] = key.split(":");
				const mark = this.marks.get(symbol);
				const markPrice = new Decimal(mark ?? entryPrice);
				return {
					symbol,
					positionSide,
					positionAmt: amount.toFixed(),
					entryPrice: entryPrice.toFixed(),
					...(mark !== null && {
						markPrice: markPrice.toFixed(8),
						unRealizedProfit: markPrice
							.minus(entryPrice)
							.times(amount)
							.toFixed(8),
					}),
					marginAsset: "USDT",
				};
			});
	}

	get assets() {
		return [...this.wallet].map(([asset, balance]) => ({
			asset,
			walletBalance: balance.toFixed(8),
			marginBalance: balance.toFixed(8),
			initialMargin: "0.00000000",
		}));
	}
}

class FakeError extends Error {
	constructor(
		readonly status: number,
		readonly code: number,
	) {
		super(String(code));
	}
}

function checkSignature(request: IncomingMessage, url: URL) {
	if (request.headers["x-mbx-apikey"] !== FAKE_BINANCE_KEY)
		throw new FakeError(401, -2015);
	const [signed, signature] = url.search.slice(1).split("&signature=");
	const expected = createHmac("sha256", FAKE_BINANCE_SECRET)
		.update(signed)
		.digest("hex");
	if (request.method !== "GET" || signature !== expected)
		throw new FakeError(400, -1022);
	const age = Date.now() - Number(url.searchParams.get("timestamp"));
	if (Math.abs(age) > Number(url.searchParams.get("recvWindow")))
		throw new FakeError(400, -1021);
}

function inRange<T extends { time: number }>(
	items: T[],
	query: URLSearchParams,
) {
	const from = Number(query.get("startTime"));
	const to = Number(query.get("endTime"));
	if (to - from > 7 * DAY_MS) throw new FakeError(400, -4165);
	if (from < Date.now() - 89 * DAY_MS) throw new FakeError(400, -4166);
	return items
		.filter((item) => item.time >= from && item.time <= to)
		.sort((a, b) => a.time - b.time)
		.slice(0, Number(query.get("limit")));
}

const INTERVAL_MINUTES: Record<string, number> = {
	"1m": 1,
	"3m": 3,
	"5m": 5,
	"15m": 15,
	"30m": 30,
	"1h": 60,
	"2h": 120,
	"4h": 240,
	"1d": 1440,
	"1w": 10_080,
};

/** Prices are public at Binance, so these requests have no key and no signature. */
function publicCandles(account: FakeBinance, query: URLSearchParams) {
	if (account.candleFailure)
		throw new FakeError(
			account.candleFailure.status,
			account.candleFailure.code,
		);
	const path = account.paths[query.get("symbol") ?? ""];
	const size = INTERVAL_MINUTES[query.get("interval") ?? ""] * 60_000;
	if (!path || !size) throw new FakeError(400, -1121);
	return candlesOf(
		path,
		size,
		Number(query.get("startTime")),
		Number(query.get("endTime")) + 1,
	).map((one) => [
		one.time,
		String(one.open),
		String(one.high),
		String(one.low),
		String(one.close),
		"1.000",
		one.time + size - 1,
	]);
}

function answer(account: FakeBinance, { pathname, searchParams }: URL) {
	const symbol = searchParams.get("symbol") ?? "";
	switch (pathname) {
		case "/fapi/v3/balance":
			return [{ accountAlias: account.alias, asset: "USDT" }];
		case "/fapi/v3/account":
			return { assets: account.assets };
		case "/fapi/v3/positionRisk":
			return account.openPositions;
		case "/fapi/v1/income":
			return inRange(account.income, searchParams);
		case "/fapi/v1/userTrades":
			if (!symbol || account.delisted.has(symbol))
				throw new FakeError(400, -1121);
			return inRange(
				account.fills.filter((fill) => fill.symbol === symbol),
				searchParams,
			);
		case "/fapi/v1/klines": {
			if (symbol !== "BNBUSDT") throw new FakeError(400, -1121);
			const first =
				Math.ceil(Number(searchParams.get("startTime")) / HOUR_MS) * HOUR_MS;
			const end = Number(searchParams.get("endTime"));
			const count = Math.max(0, Math.floor((end - first) / HOUR_MS) + 1);
			return Array.from({ length: count }, (_, index) => [
				first + index * HOUR_MS,
				BNB_PRICE,
				BNB_PRICE,
			]);
		}
		default:
			throw new FakeError(404, -1);
	}
}

/** A local Futures API. It reads `account` on each request, so a test can change it. */
export async function startFakeBinance(account: FakeBinance, port = 0) {
	const server = createServer((request, response) => {
		const send = (status: number, body: object) =>
			response
				.writeHead(status, { "content-type": "application/json" })
				// Binance writes a transaction ID as a number, not as text.
				.end(JSON.stringify(body).replace(/"tranId":"(\d+)"/g, '"tranId":$1'));
		try {
			const url = new URL(request.url ?? "/", `http://${request.headers.host}`);
			if (
				url.pathname === "/fapi/v1/klines" &&
				!url.searchParams.has("signature")
			) {
				send(200, publicCandles(account, url.searchParams));
				return;
			}
			checkSignature(request, url);
			if (account.failure)
				throw new FakeError(account.failure.status, account.failure.code);
			send(200, answer(account, url));
		} catch (error) {
			const { status, code } =
				error instanceof FakeError ? error : new FakeError(500, -1000);
			send(status, { code, msg: "Fake error" });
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

/** The account that e2e/broker.spec.ts connects: a deposit, a closed long and short, and an open long. */
export function sampleBinance(now = Date.now()) {
	const ago = (hours: number) => new Date(now - hours * HOUR_MS);
	const account = new FakeBinance();
	account.book(ago(200), "TRANSFER", 1000);
	const btc = { symbol: "BTCUSDT", fee: 1 };
	account.trade({ ...btc, at: ago(100), quantity: 0.01, price: 100_000 });
	account.trade({ ...btc, at: ago(99), quantity: 0.01, price: 102_000 });
	account.book(ago(96), "FUNDING_FEE", -0.5, { symbol: "BTCUSDT" });
	account.trade({ ...btc, at: ago(90), quantity: -0.005, price: 103_000 });
	account.trade({ ...btc, at: ago(89), quantity: -0.015, price: 105_000 });
	const eth = { symbol: "ETHUSDT", fee: 0.5 };
	account.trade({ ...eth, at: ago(50), quantity: -1, price: 3000 });
	account.trade({ ...eth, at: ago(48), quantity: 1, price: 3020 });
	account.trade({ ...eth, at: ago(5), quantity: 0.5, price: 3100 });
	account.marks.set("ETHUSDT", "3150.5");
	account.paths = {
		BTCUSDT: pathThrough([
			[ago(120), 98_500],
			[ago(100), 100_000],
			[ago(99), 102_000],
			[ago(95), 101_200],
			[ago(90), 103_000],
			[ago(89), 105_000],
			[ago(80), 104_000],
		]),
		ETHUSDT: pathThrough([
			[ago(52), 3010],
			[ago(50), 3000],
			[ago(48), 3020],
			[ago(5), 3100],
			[ago(0), 3150.5],
		]),
	};
	return account;
}
