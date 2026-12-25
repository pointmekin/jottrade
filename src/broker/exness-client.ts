import type { z } from "zod";
import {
	BrokerError,
	BrokerErrorCause,
	noAnswerReason,
	wait,
} from "./broker-error";
import type { BrokerKey } from "./credentials";
import {
	accessPointSchema,
	accountSchema,
	candleHistorySchema,
	candlesSchema,
	conditionsSchema,
	dealsPageSchema,
	errorSchema,
	instrumentsSchema,
	limitsSchema,
	ordersPageSchema,
	snapshotSchema,
} from "./exness-schema";
import { readPrivateKey, signedGetHeaders } from "./exness-signature";

const DEFAULT_GATEWAY = "https://api.exness.com";
const TIMEOUT_MS = 20_000;
const EXTRA_TIMEOUT_MS = 5000;
/** A new server needs three requests for its first candles. Keep this below LEASE_MS in src/db/trade-candles.ts. */
const CANDLES_TIMEOUT_MS = 12_000;
/** Exness allows two history requests per second for each account. */
const HISTORY_GAP_MS = 550;
const RATE_LIMIT_WAITS_MS = [1500, 3000, 6000];
const PAGE_SIZE = 200;
const DEFAULT_HISTORY_DAYS = 30;

/** Exness limits discovery and asks each client to keep the address of an account. */
const accessPoints = new Map<string, string>();
/** The names change rarely, so one read serves all charts of an account, also the charts that load during it. */
const instrumentReads = new Map<string, Promise<string[]>>();
/** The charts that waited for one read of the names must not ask for their candles all together. */
const nextCandlesAt = new Map<string, number>();

const KEY_MESSAGES: Record<string, string> = {
	AUTH_INVALID_API_KEY:
		"Exness does not accept this API key. It can be wrong, expired or revoked.",
	AUTH_INVALID_SIGNATURE:
		"The private key does not match the API key. Copy both again from Exness.",
	AUTH_PERMISSION_DENIED:
		"This API key has no access to this account. Check the trading account, the scope and the allowed IPs of the key in Exness.",
	ACCOUNT_NOT_FOUND:
		"Exness did not find this account number. Check the number and the accounts of the key.",
};
const NO_DATA_ERRORS = new Set([
	"MARKET_INSTRUMENT_NOT_FOUND",
	// Exness sends this one with status 503.
	"MARKET_NO_QUOTES",
	"REQUEST_INVALID_TIME_RANGE",
]);
const UNAVAILABLE = "Exness did not answer. Try again in a few minutes.";

function toError(status: number, body: unknown): BrokerError {
	const parsed = errorSchema.safeParse(body);
	const name = parsed.data?.error_message ?? "";
	if (KEY_MESSAGES[name]) return new BrokerError(KEY_MESSAGES[name], true);
	if (parsed.data?.cloudflare_error)
		return new BrokerError("Exness blocked the request from this server.");
	if (status === 401)
		return new BrokerError(KEY_MESSAGES.AUTH_INVALID_API_KEY, true);
	if (status === 429)
		return new BrokerError(
			"Exness limits how often this account can sync. Try again in a minute.",
			false,
			BrokerErrorCause.RateLimit,
		);
	if (status >= 500 && !NO_DATA_ERRORS.has(name))
		return new BrokerError(UNAVAILABLE);
	const reason = name || `HTTP ${status}`;
	return new BrokerError(
		`Exness refused the request (${reason}).`,
		false,
		NO_DATA_ERRORS.has(name) ? BrokerErrorCause.NoData : null,
	);
}

/** The answer in words for the server log. Only a name in the Exness format goes in it. */
function answerText(status: number, body: unknown): string {
	const parsed = errorSchema.safeParse(body).data;
	const name = parsed?.error_message ?? "";
	if (/^[A-Z_]+$/.test(name)) return `HTTP ${status} ${name}`;
	return `HTTP ${status}${parsed?.cloudflare_error ? " from Cloudflare" : ""}`;
}

const refusedError = (step: string, status: number, body: unknown) =>
	toError(status, body).withDetail(`${step}: ${answerText(status, body)}`);

function unreadableError(step: string, body: unknown, { issues }: z.ZodError) {
	const place = body === null ? "no JSON" : issues[0]?.path.join(".");
	return new BrokerError(
		`Exness sent data that JotTrade cannot read (${place}).`,
	).withDetail(`${step}: unreadable answer (${place})`);
}

/** The signed headers go only to Exness, whatever host the discovery answer names. */
function trustedOrigin(accessPoint: string, gateway: string): string {
	const url = URL.parse(accessPoint);
	const isExness =
		url?.protocol === "https:" &&
		(url.hostname.endsWith(".exness.com") ||
			url.hostname.endsWith(".exness-api.com"));
	if (!url || (!isExness && url.origin !== gateway))
		throw new BrokerError("Exness returned an unknown server address.");
	return url.origin;
}

function loadPrivateKey(value: string) {
	try {
		return readPrivateKey(value);
	} catch {
		throw new BrokerError(
			"JotTrade cannot read this private key. Copy it again from Exness.",
			true,
		);
	}
}

function gatewayOrigin(): string {
	const url = URL.parse(process.env.EXNESS_API_URL || DEFAULT_GATEWAY);
	if (!url) throw new Error("EXNESS_API_URL is not a URL.");
	return url.origin;
}

/** `isExtra` is for data that a sync can miss: it fails fast and does not wait for a rate limit. */
type GetOptions = {
	attempt?: number;
	isExtra?: boolean;
	/** One time limit for the search of the server address and the request together. */
	signal?: AbortSignal;
};

const withoutSuffix = (name: string) => name.replace(/[a-z]$/, "");

/**
 * The name that this account has for an instrument of the journal. The journal has capitals only,
 * and an account type can have a suffix: EURUSDm is EURUSDM there, and EURUSD on another account type.
 */
export function findInstrument(names: string[], symbol: string) {
	const named = (wanted: string) =>
		names.find((name) => withoutSuffix(name) === wanted);
	return (
		names.find((name) => name.toUpperCase() === symbol) ??
		named(symbol) ??
		named(symbol.replace(/[MC]$/, ""))
	);
}

function instrumentsOf(
	account: string,
	read: () => Promise<z.infer<typeof instrumentsSchema>>,
) {
	const running = instrumentReads.get(account);
	if (running) return running;
	const names = read().then(({ instruments }) => instruments);
	instrumentReads.set(account, names);
	names.catch(() => instrumentReads.delete(account));
	return names;
}

function candlesTurn(account: string) {
	const now = Date.now();
	const at = Math.max(now, nextCandlesAt.get(account) ?? 0);
	nextCandlesAt.set(account, at + HISTORY_GAP_MS);
	return wait(at - now);
}

export type HistoryRange = { from: Date; to: Date };

type CandleKind = { timeframe: string; price: "bid" | "ask" };

const candleQuery = (
	instrument: string,
	{ timeframe, price }: CandleKind,
	range: HistoryRange,
) =>
	new URLSearchParams({
		instrument,
		price_type: price,
		timeframe,
		from: range.from.toISOString(),
		to: range.to.toISOString(),
	});

const lastQuoteQuery = (instrument: string) =>
	new URLSearchParams({
		instrument,
		price_type: "both",
		timeframe: "M1",
		from: new Date().toISOString(),
		// Exness counts back from `from` for a negative number.
		count: "-1",
	});

export function createExnessClient(key: BrokerKey, accountId: string) {
	const gateway = gatewayOrigin();
	const privateKey = loadPrivateKey(key.privateKey);
	const accessPointKey = `${gateway}/${accountId}`;
	let nextHistoryAt = 0;

	async function get<T extends z.ZodType>(
		origin: string,
		path: string,
		schema: T,
		{ attempt = 0, isExtra = false, signal }: GetOptions = {},
	): Promise<z.infer<T>> {
		const step = path.split("?")[0].replace(accountId, ":id");
		const response = await fetch(origin + path, {
			headers: signedGetHeaders(key.apiKey, privateKey, path),
			redirect: "error",
			signal:
				signal ?? AbortSignal.timeout(isExtra ? EXTRA_TIMEOUT_MS : TIMEOUT_MS),
		}).catch((error: unknown) => {
			if (!isExtra) accessPoints.delete(accessPointKey);
			throw new BrokerError(UNAVAILABLE).withDetail(
				`${step}: ${noAnswerReason(error)}`,
			);
		});
		const body: unknown = await response.json().catch(() => null);
		const retryWait = RATE_LIMIT_WAITS_MS.at(attempt);
		if (response.status === 429 && retryWait !== undefined && !isExtra) {
			await wait(retryWait);
			return get(origin, path, schema, { attempt: attempt + 1 });
		}
		// Exness can move an account, so the next request asks for its address again.
		if (!isExtra && (response.status === 404 || response.status >= 500))
			accessPoints.delete(accessPointKey);
		if (!response.ok) throw refusedError(step, response.status, body);
		const parsed = schema.safeParse(body);
		if (!parsed.success) throw unreadableError(step, body, parsed.error);
		return parsed.data;
	}

	async function trader<T extends z.ZodType>(
		path: string,
		schema: T,
		options?: GetOptions,
	) {
		let accessPoint = accessPoints.get(accessPointKey);
		if (!accessPoint) {
			const found = await get(
				gateway,
				`/v1/trading/access-point?account_id=${accountId}`,
				accessPointSchema,
				options,
			);
			accessPoint = trustedOrigin(found.access_point, gateway);
			accessPoints.set(accessPointKey, accessPoint);
		}
		return get(accessPoint, path, schema, options);
	}

	async function* history<T extends z.ZodType>(
		name: "deals" | "orders",
		range: HistoryRange,
		schema: T,
	): AsyncGenerator<z.infer<T>> {
		const base = `/v1/history/accounts/${accountId}/${name}`;
		let query = new URLSearchParams({
			from: range.from.toISOString(),
			to: range.to.toISOString(),
			limit: String(PAGE_SIZE),
		});
		for (;;) {
			await wait(Math.max(0, nextHistoryAt - Date.now()));
			nextHistoryAt = Date.now() + HISTORY_GAP_MS;
			const result = await trader(`${base}?${query}`, schema);
			yield result;
			const cursor = (result as { next_cursor?: string }).next_cursor;
			const hasMore = (result as { has_more?: boolean }).has_more;
			if (!cursor || hasMore === false) return;
			query = new URLSearchParams({ cursor, limit: String(PAGE_SIZE) });
		}
	}

	return {
		account: () =>
			trader(`/v1/configuration/accounts/${accountId}/account`, accountSchema),
		snapshot: () =>
			trader(`/v1/trading/accounts/${accountId}/snapshot`, snapshotSchema),
		/** The bid and the ask at the end of the newest one-minute candle. Undefined when there is none. */
		async lastQuote(symbol: string) {
			const query = lastQuoteQuery(symbol);
			const { candles } = await trader(
				`/v1/market-data/accounts/${accountId}/candles?${query}`,
				candlesSchema,
				{ isExtra: true },
			);
			const last = candles.at(-1);
			return (
				last && { time: last.time, bid: last.bid.close, ask: last.ask.close }
			);
		},
		/** The candles that open from `from` until before `to`, oldest first. It asks once and does not wait for a rate limit. */
		async candles(symbol: string, size: CandleKind, range: HistoryRange) {
			// One time limit for the address, the name and the candles together.
			const signal = AbortSignal.timeout(CANDLES_TIMEOUT_MS);
			const options = { isExtra: true, signal };
			const names = await instrumentsOf(accessPointKey, () =>
				trader(
					`/v1/configuration/accounts/${accountId}/instruments`,
					instrumentsSchema,
					options,
				),
			);
			const instrument = findInstrument(names, symbol) ?? symbol;
			const query = candleQuery(instrument, size, range);
			await candlesTurn(accessPointKey);
			const { candles } = await trader(
				`/v1/market-data/accounts/${accountId}/candles?${query}`,
				candleHistorySchema,
				options,
			);
			return candles;
		},
		conditions: (symbol: string, options?: GetOptions) =>
			trader(
				`/v1/configuration/accounts/${accountId}/instruments/${encodeURIComponent(symbol)}/conditions`,
				conditionsSchema,
				options,
			),
		async historyDays() {
			const { limits } = await trader(
				`/v1/configuration/accounts/${accountId}/limits`,
				limitsSchema,
			);
			const deals = limits.rest.methods.find(
				(method) => method.api_operation_id === "getDealsHistory",
			)?.limits;
			const age = deals?.history_age_days ?? DEFAULT_HISTORY_DAYS;
			return { age, range: Math.min(deals?.history_range_days ?? age, age) };
		},
		deals: (range: HistoryRange) => history("deals", range, dealsPageSchema),
		orders: (range: HistoryRange) => history("orders", range, ordersPageSchema),
	};
}
export type ExnessClient = ReturnType<typeof createExnessClient>;
