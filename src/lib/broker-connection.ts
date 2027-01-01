import { z } from "zod";
import { Broker } from "./broker";
import type { ImportKind } from "./import-batch";

export const BrokerConnectionStatus = {
	Active: "ACTIVE",
	KeyRejected: "KEY_REJECTED",
} as const;
export type BrokerConnectionStatus =
	(typeof BrokerConnectionStatus)[keyof typeof BrokerConnectionStatus];

/** An open page syncs a connection again when its last sync is older than this. */
export const BROKER_SYNC_STALE_MS = 15 * 60 * 1000;

/** What the broker reported about the account at the last sync. Money is a decimal string in `currency`. */
export type BrokerAccountSnapshot = {
	name: string;
	type: string;
	isDemo: boolean;
	currency: string;
	leverage: string | null;
	balance: string;
	equity: string;
	usedMargin: string;
	openPositions: number;
	/** Money that the broker already booked for positions that are still open. */
	openCharges: string;
	/** Fees that a Binance user paid in BNB, in dollars. They reduce the P&L and not `balance`. */
	outsideFees?: string;
	capturedAt: string;
};

export type BrokerReviewBatch = {
	id: string;
	kind: ImportKind;
	rows: number;
};

export type BrokerConnectionView = {
	id: number;
	broker: Broker;
	portfolioId: number;
	portfolioName: string;
	/** No sync runs while the account is archived. */
	isArchived: boolean;
	externalAccountId: string;
	keyHint: string;
	status: BrokerConnectionStatus;
	account: BrokerAccountSnapshot | null;
	lastSyncedAt: string | null;
	lastError: string | null;
	reviews: BrokerReviewBatch[];
	/** Broker balance minus journal balance; null before the first sync. */
	balanceDifference: string | null;
	firstActivityAt: string | null;
};

export type BrokerSyncResult = {
	connectionId: number;
	trades: number;
	accountEntries: number;
	needsReview: number;
	error: string | null;
};

export type BrokerConnectResult = BrokerSyncResult & { portfolioId: number };

const SEED = /^(?:[0-9a-f]{64}|[0-9a-f]{128})$/i;
const PEM = /-----BEGIN PRIVATE KEY-----[\s\S]+-----END PRIVATE KEY-----/;

const apiKey = z.string().trim().min(8, "Enter the API key.").max(256);
const connectFields = {
	broker: z.enum(Broker),
	/** Null creates a JotTrade account from the broker account. */
	portfolioId: z.number().int().positive().nullable(),
};

const exnessKeySchema = z.object({
	apiKey,
	privateKey: z
		.string()
		.trim()
		.max(1024)
		.refine((value) => SEED.test(value) || PEM.test(value), {
			message:
				"Enter the private signing key that Exness showed: 128 hex characters.",
		}),
});
const binanceKeySchema = z.object({
	apiKey,
	privateKey: z
		.string()
		.trim()
		.regex(
			/^[A-Za-z0-9]{32,128}$/,
			"Enter the secret key that Binance showed: 64 letters and digits.",
		),
});

export const brokerKeySchemas = {
	[Broker.Exness]: exnessKeySchema,
	[Broker.Binance]: binanceKeySchema,
} as const;
export type BrokerKeyInput = z.infer<typeof exnessKeySchema>;

export const connectBrokerSchemas = {
	[Broker.Exness]: exnessKeySchema.extend({
		...connectFields,
		accountId: z
			.string()
			.trim()
			.regex(/^\d{1,20}$/, "Enter the account number, digits only."),
	}),
	[Broker.Binance]: binanceKeySchema.extend({
		...connectFields,
		// One key opens one account, and Binance names it.
		accountId: z.string().max(0),
	}),
} as const;
export const connectBrokerSchema = z.discriminatedUnion("broker", [
	connectBrokerSchemas[Broker.Exness].extend({
		broker: z.literal(Broker.Exness),
	}),
	connectBrokerSchemas[Broker.Binance].extend({
		broker: z.literal(Broker.Binance),
	}),
]);
export type ConnectBrokerInput = z.infer<
	(typeof connectBrokerSchemas)[typeof Broker.Exness]
>;

const count = (value: number, one: string, many: string) =>
	`${value} ${value === 1 ? one : many}`;

export const needsDecision = (rows: number) =>
	`${count(rows, "record needs", "records need")} your decision`;

/** One line for a finished sync. Null when it changed nothing. */
export function describeSync(
	result: Pick<BrokerSyncResult, "trades" | "accountEntries" | "needsReview">,
): string | null {
	const added = [
		result.trades && count(result.trades, "trade", "trades"),
		result.accountEntries &&
			count(result.accountEntries, "account entry", "account entries"),
	].filter(Boolean);
	const parts = [
		added.length > 0 && `Synced ${added.join(" and ")}`,
		result.needsReview > 0 && needsDecision(result.needsReview),
	].filter(Boolean);
	return parts.length ? `${parts.join(". ")}.` : null;
}

export const reviewRows = (connection: Pick<BrokerConnectionView, "reviews">) =>
	connection.reviews.reduce((total, review) => total + review.rows, 0);
