import type { z } from "zod";
import type { BrokerKey } from "./credentials";
import {
	accessPointSchema,
	accountSchema,
	conditionsSchema,
	dealsPageSchema,
	errorSchema,
	limitsSchema,
	ordersPageSchema,
	snapshotSchema,
} from "./exness-schema";
import { readPrivateKey, signedGetHeaders } from "./exness-signature";

const DEFAULT_GATEWAY = "https://api.exness.com";
const TIMEOUT_MS = 20_000;
/** Exness allows two history requests per second for each account. */
const HISTORY_GAP_MS = 550;
const RATE_LIMIT_WAITS_MS = [1500, 3000, 6000];
const PAGE_SIZE = 200;
const DEFAULT_HISTORY_DAYS = 30;

/** Exness limits discovery and asks each client to keep the address of an account. */
const accessPoints = new Map<string, string>();

/** `isKeyProblem` means that a retry cannot work until the user changes the key. */
export class ExnessError extends Error {
	constructor(
		message: string,
		readonly isKeyProblem = false,
	) {
		super(message);
		this.name = "ExnessError";
	}
}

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
const UNAVAILABLE = "Exness did not answer. Try again in a few minutes.";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function toError(status: number, body: unknown): ExnessError {
	const parsed = errorSchema.safeParse(body);
	const name = parsed.data?.error_message ?? "";
	if (KEY_MESSAGES[name]) return new ExnessError(KEY_MESSAGES[name], true);
	if (parsed.data?.cloudflare_error)
		return new ExnessError("Exness blocked the request from this server.");
	if (status === 401)
		return new ExnessError(KEY_MESSAGES.AUTH_INVALID_API_KEY, true);
	if (status === 429)
		return new ExnessError(
			"Exness limits how often this account can sync. Try again in a minute.",
		);
	if (status >= 500) return new ExnessError(UNAVAILABLE);
	const reason = name || `HTTP ${status}`;
	return new ExnessError(`Exness refused the request (${reason}).`);
}

/** The signed headers go only to Exness, whatever host the discovery answer names. */
function trustedOrigin(accessPoint: string, gateway: string): string {
	const url = URL.parse(accessPoint);
	const isExness =
		url?.protocol === "https:" &&
		(url.hostname.endsWith(".exness.com") ||
			url.hostname.endsWith(".exness-api.com"));
	if (!url || (!isExness && url.origin !== gateway))
		throw new ExnessError("Exness returned an unknown server address.");
	return url.origin;
}

function loadPrivateKey(value: string) {
	try {
		return readPrivateKey(value);
	} catch {
		throw new ExnessError(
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

export type HistoryRange = { from: Date; to: Date };

export function createExnessClient(key: BrokerKey, accountId: string) {
	const gateway = gatewayOrigin();
	const privateKey = loadPrivateKey(key.privateKey);
	const accessPointKey = `${gateway}/${accountId}`;
	let nextHistoryAt = 0;

	async function get<T extends z.ZodType>(
		origin: string,
		path: string,
		schema: T,
		attempt = 0,
	): Promise<z.infer<T>> {
		const response = await fetch(origin + path, {
			headers: signedGetHeaders(key.apiKey, privateKey, path),
			redirect: "error",
			signal: AbortSignal.timeout(TIMEOUT_MS),
		}).catch(() => {
			accessPoints.delete(accessPointKey);
			throw new ExnessError(UNAVAILABLE);
		});
		const body: unknown = await response.json().catch(() => null);
		const retryWait = RATE_LIMIT_WAITS_MS.at(attempt);
		if (response.status === 429 && retryWait !== undefined) {
			await wait(retryWait);
			return get(origin, path, schema, attempt + 1);
		}
		// Exness can move an account, so the next request asks for its address again.
		if (response.status === 404 || response.status >= 500)
			accessPoints.delete(accessPointKey);
		if (!response.ok) throw toError(response.status, body);
		const parsed = schema.safeParse(body);
		if (!parsed.success)
			throw new ExnessError(
				`Exness sent data that JotTrade cannot read (${parsed.error.issues[0]?.path.join(".")}).`,
			);
		return parsed.data;
	}

	async function trader<T extends z.ZodType>(path: string, schema: T) {
		let accessPoint = accessPoints.get(accessPointKey);
		if (!accessPoint) {
			const found = await get(
				gateway,
				`/v1/trading/access-point?account_id=${accountId}`,
				accessPointSchema,
			);
			accessPoint = trustedOrigin(found.access_point, gateway);
			accessPoints.set(accessPointKey, accessPoint);
		}
		return get(accessPoint, path, schema);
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
		conditions: (symbol: string) =>
			trader(
				`/v1/configuration/accounts/${accountId}/instruments/${encodeURIComponent(symbol)}/conditions`,
				conditionsSchema,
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
