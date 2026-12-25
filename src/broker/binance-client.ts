import { createHmac } from "node:crypto";
import type { z } from "zod";
import {
	accountSchema,
	balancesSchema,
	candleHistorySchema,
	candlesSchema,
	errorSchema,
	fillsSchema,
	incomeSchema,
	positionsSchema,
} from "./binance-schema";
import {
	BrokerError,
	BrokerErrorCause,
	noAnswerReason,
	wait,
} from "./broker-error";
import type { BrokerKey } from "./credentials";
import type { HistoryRange } from "./exness-client";

const DEFAULT_API = "https://fapi.binance.com";
const TIMEOUT_MS = 20_000;
const RECEIVE_WINDOW_MS = 10_000;
const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
const PAGE_SIZE = 1000;
/** Binance allows at most 7 days in one trade request. */
const WINDOW_MS = 7 * 24 * HOUR_MS - 1;
/** Binance allows a weight of 2400 per minute for each IP address, which other syncs share. */
const SAFE_WEIGHT = 1800;

const INVALID_SYMBOL = -1121;
const KEY_MESSAGES: Record<number, string> = {
	[-1022]:
		"The secret key does not match the API key. Copy both again from Binance.",
	[-2014]: "Binance does not accept this API key. Copy it again from Binance.",
	[-2015]:
		"Binance refused this API key. Make sure that it is not deleted, that Enable Reading is on, that its IP access is unrestricted, and that you opened the Futures account before you created the key.",
};
const UNAVAILABLE = "Binance did not answer. Try again in a few minutes.";
const LIMITED =
	"Binance limits how often JotTrade can sync. Try again in a few minutes.";

function toError(status: number, code: number | undefined): BrokerError {
	const keyMessage = code === undefined ? undefined : KEY_MESSAGES[code];
	if (keyMessage) return new BrokerError(keyMessage, true);
	if (status === 451)
		return new BrokerError(
			"Binance does not accept requests from the region of the JotTrade server.",
		);
	if (status === 403)
		return new BrokerError("Binance blocked the request from this server.");
	if (status === 429 || status === 418)
		return new BrokerError(LIMITED, false, BrokerErrorCause.RateLimit);
	if (status >= 500) return new BrokerError(UNAVAILABLE);
	const reason = code ?? `HTTP ${status}`;
	return new BrokerError(`Binance refused the request (${reason}).`);
}

/** Some transaction IDs are larger than a JavaScript number can hold, so read them as text. */
function parseBody(text: string): unknown {
	try {
		return JSON.parse(text.replace(/"tranId"\s*:\s*(\d+)/g, '"tranId":"$1"'));
	} catch {
		return null;
	}
}

function apiOrigin(): string {
	const url = URL.parse(process.env.BINANCE_API_URL || DEFAULT_API);
	if (!url) throw new Error("BINANCE_API_URL is not a URL.");
	return url.origin;
}

type Params = Record<string, string | number>;

/** Reads a USDⓈ-M Futures account. It has no function for another method than GET, so this app cannot trade. */
export function createBinanceClient(key: BrokerKey) {
	const origin = apiOrigin();
	let resumeAt = 0;

	function signedQuery(params: Params) {
		const query = new URLSearchParams({
			...Object.fromEntries(
				Object.entries(params).map(([name, value]) => [name, String(value)]),
			),
			recvWindow: String(RECEIVE_WINDOW_MS),
			timestamp: String(Date.now()),
		}).toString();
		const signature = createHmac("sha256", key.privateKey)
			.update(query)
			.digest("hex");
		return `${query}&signature=${signature}`;
	}

	/** Undefined when Binance does not know the symbol. */
	async function request<T extends z.ZodType>(
		path: string,
		params: Params,
		schema: T,
		isRetry = false,
	): Promise<z.infer<T> | undefined> {
		await wait(Math.max(0, resumeAt - Date.now()));
		const response = await fetch(`${origin}${path}?${signedQuery(params)}`, {
			headers: { "X-MBX-APIKEY": key.apiKey, "User-Agent": "JotTrade/1.0" },
			redirect: "error",
			signal: AbortSignal.timeout(TIMEOUT_MS),
		}).catch(() => {
			throw new BrokerError(UNAVAILABLE);
		});
		const nextMinute = (Math.floor(Date.now() / MINUTE_MS) + 1) * MINUTE_MS;
		const weight = Number(response.headers.get("x-mbx-used-weight-1m"));
		if (weight > SAFE_WEIGHT || response.status === 429) resumeAt = nextMinute;
		const body = parseBody(await response.text().catch(() => ""));
		if (response.status === 429 && !isRetry)
			return request(path, params, schema, true);
		if (!response.ok) {
			const code = errorSchema.safeParse(body).data?.code;
			if (code === INVALID_SYMBOL) return undefined;
			throw toError(response.status, code);
		}
		const parsed = schema.safeParse(body);
		if (!parsed.success)
			throw new BrokerError(
				`Binance sent data that JotTrade cannot read (${parsed.error.issues[0]?.path.join(".")}).`,
			);
		return parsed.data;
	}

	async function get<T extends z.ZodType>(
		path: string,
		schema: T,
	): Promise<z.infer<T>> {
		const result = await request(path, {}, schema);
		if (result === undefined) throw toError(400, INVALID_SYMBOL);
		return result;
	}

	/** A full page can hide records, so it is read again as two shorter ranges. */
	async function page<T>(
		path: string,
		params: Params,
		schema: z.ZodType<T[]>,
		from: number,
		to: number,
	): Promise<T[]> {
		const range = { startTime: from, endTime: to, limit: PAGE_SIZE };
		const items = (await request(path, { ...params, ...range }, schema)) ?? [];
		if (items.length < PAGE_SIZE) return items;
		if (from >= to)
			throw new BrokerError(
				"Binance has more records in one moment than JotTrade can read.",
			);
		const middle = Math.floor((from + to) / 2);
		return [
			...(await page(path, params, schema, from, middle)),
			...(await page(path, params, schema, middle + 1, to)),
		];
	}

	async function history<T>(
		path: string,
		params: Params,
		schema: z.ZodType<T[]>,
		range: HistoryRange,
	): Promise<T[]> {
		const items: T[] = [];
		const end = range.to.getTime();
		for (let from = range.from.getTime(); from <= end; from += WINDOW_MS + 1)
			// One window at a time: the request weight limits how fast this can go.
			// react-doctor-disable-next-line react-doctor/async-await-in-loop
			items.push(
				...(await page(
					path,
					params,
					schema,
					from,
					Math.min(from + WINDOW_MS, end),
				)),
			);
		return items;
	}

	return {
		/** The code that Binance gives to a Futures account. The API does not return the user ID. */
		async accountId() {
			const [balance] = await get("/fapi/v3/balance", balancesSchema);
			if (!balance)
				throw new BrokerError(
					"This Binance account has no USD-M Futures account. Open one in Binance first.",
				);
			return balance.accountAlias;
		},
		account: () => get("/fapi/v3/account", accountSchema),
		positions: () => get("/fapi/v3/positionRisk", positionsSchema),
		income: (range: HistoryRange) =>
			history("/fapi/v1/income", {}, incomeSchema, range),
		fills: (symbol: string, range: HistoryRange) =>
			history("/fapi/v1/userTrades", { symbol }, fillsSchema, range),
		/** The dollar price of an asset at the start of each hour. */
		async hourlyPrices(asset: string, range: HistoryRange) {
			const firstHour = Math.floor(range.from.getTime() / HOUR_MS) * HOUR_MS;
			const candles = await history(
				"/fapi/v1/klines",
				{ symbol: `${asset}USDT`, interval: "1h" },
				candlesSchema,
				{ from: new Date(firstHour), to: range.to },
			);
			return new Map(candles.map(([time, price]) => [time, price]));
		},
	};
}
export type BinanceClient = ReturnType<typeof createBinanceClient>;

const CANDLE_TIMEOUT_MS = 5000;
/** Candles stop well before the weight that makes a sync wait. */
const CANDLE_WEIGHT = 1200;
let candlesResumeAt = 0;

/** Public prices of the futures market, oldest first. The request holds no key and nothing about the account. */
export async function readBinanceCandles(
	symbol: string,
	interval: string,
	range: HistoryRange,
) {
	if (Date.now() < candlesResumeAt)
		throw new BrokerError(LIMITED, false, BrokerErrorCause.RateLimit);
	const query = new URLSearchParams({
		symbol,
		interval,
		startTime: String(range.from.getTime()),
		endTime: String(range.to.getTime() - 1),
		limit: String(PAGE_SIZE),
	});
	const response = await fetch(`${apiOrigin()}/fapi/v1/klines?${query}`, {
		headers: { "User-Agent": "JotTrade/1.0" },
		redirect: "error",
		signal: AbortSignal.timeout(CANDLE_TIMEOUT_MS),
	}).catch((error: unknown) => {
		throw new BrokerError(UNAVAILABLE).withDetail(noAnswerReason(error));
	});
	const weight = Number(response.headers.get("x-mbx-used-weight-1m"));
	const isLimited = response.status === 429 || response.status === 418;
	if (isLimited || weight > CANDLE_WEIGHT)
		candlesResumeAt = Date.now() + MINUTE_MS;
	const body: unknown = await response.json().catch(() => null);
	if (!response.ok) {
		const code = errorSchema.safeParse(body).data?.code;
		if (code === INVALID_SYMBOL)
			throw new BrokerError(
				`Binance does not know ${symbol}.`,
				false,
				BrokerErrorCause.NoData,
			);
		throw toError(response.status, code).withDetail(
			`HTTP ${response.status}, code ${code ?? "none"}`,
		);
	}
	const parsed = candleHistorySchema.safeParse(body);
	if (!parsed.success)
		throw new BrokerError("Binance sent candles that JotTrade cannot read.");
	return parsed.data;
}
