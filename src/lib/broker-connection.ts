import { z } from "zod";
import type { ImportKind } from "./import-batch";

export const BrokerConnectionStatus = {
	Active: "ACTIVE",
	KeyRejected: "KEY_REJECTED",
} as const;
export type BrokerConnectionStatus =
	(typeof BrokerConnectionStatus)[keyof typeof BrokerConnectionStatus];

/** An open page syncs a connection again when its last sync is older than this. */
export const BROKER_SYNC_STALE_MS = 15 * 60 * 1000;

/** What Exness reported about the account at the last sync. Money is a decimal string in `currency`. */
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
	/** Commission and swap that Exness already took for positions that are still open. */
	openCharges: string;
	capturedAt: string;
};

export type BrokerReviewBatch = {
	id: string;
	kind: ImportKind;
	rows: number;
};

export type BrokerConnectionView = {
	id: number;
	portfolioId: number;
	portfolioName: string;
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

export const brokerKeySchema = z.object({
	apiKey: z.string().trim().min(8, "Enter the API key.").max(256),
	privateKey: z
		.string()
		.trim()
		.max(1024)
		.refine((value) => SEED.test(value) || PEM.test(value), {
			message:
				"Enter the private signing key that Exness showed: 128 hex characters.",
		}),
});

export type BrokerKeyInput = z.infer<typeof brokerKeySchema>;

export const connectBrokerSchema = brokerKeySchema.extend({
	accountId: z
		.string()
		.trim()
		.regex(/^\d{1,20}$/, "Enter the account number, digits only."),
	/** Null creates a JotTrade account from the Exness account. */
	portfolioId: z.number().int().positive().nullable(),
});
export type ConnectBrokerInput = z.infer<typeof connectBrokerSchema>;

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
