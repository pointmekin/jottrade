import {
	type BrokerConnection,
	claimSync,
	finishSync,
	isConnectionArchived,
	releaseSync,
} from "@/db/broker-connections";
import { requireOwnedPortfolio } from "@/db/portfolios";
import { ACCOUNT_ARCHIVED } from "@/lib/account";
import { Broker } from "@/lib/broker";
import type { BrokerSyncResult } from "@/lib/broker-connection";
import { DEFAULT_CURRENCY } from "@/lib/currency";
import { binanceProvider } from "./binance-sync";
import { BrokerError } from "./broker-error";
import type { BrokerProvider } from "./broker-provider";
import { credentialScope, decryptBrokerKey } from "./credentials";
import { exnessProvider } from "./exness-sync";

export const brokerProviders: Record<Broker, BrokerProvider> = {
	[Broker.Exness]: exnessProvider,
	[Broker.Binance]: binanceProvider,
};

async function runSync(connection: BrokerConnection) {
	const key = decryptBrokerKey(
		connection.encryptedKey,
		credentialScope(connection.userId, connection.externalAccountId),
	);
	if (!key)
		throw new BrokerError(
			"JotTrade cannot read the saved key any more. Enter it again.",
			true,
		);
	const startedAt = Date.now();
	const portfolio = await requireOwnedPortfolio(
		connection.userId,
		connection.portfolioId,
	);
	const { counts, account } = await brokerProviders[connection.broker].sync({
		connection,
		key,
		startedAt,
		reportingCurrency: portfolio.currency ?? DEFAULT_CURRENCY,
	});
	await finishSync(connection.id, {
		syncedThrough: new Date(startedAt),
		account,
	});
	return counts;
}

const INTERNAL_ERROR =
	"The sync stopped because of a problem in JotTrade. Try again.";

/** Syncs one connection. The caller checks who owns it. A failure is in the result and on the connection. */
export async function syncConnection(
	connectionId: number,
): Promise<BrokerSyncResult> {
	const empty = { connectionId, trades: 0, accountEntries: 0, needsReview: 0 };
	const connection = await claimSync(connectionId);
	if (!connection)
		return {
			...empty,
			error: (await isConnectionArchived(connectionId))
				? ACCOUNT_ARCHIVED
				: "A sync of this account already runs.",
		};
	try {
		return { ...empty, ...(await runSync(connection)), error: null };
	} catch (error) {
		if (await isConnectionArchived(connectionId)) {
			await releaseSync(connectionId);
			return { ...empty, error: ACCOUNT_ARCHIVED };
		}
		const isKnown = error instanceof BrokerError;
		if (!isKnown)
			// The cause has no query parameters, so no account data goes to the log.
			console.error(
				`Broker sync ${connectionId} failed`,
				error instanceof Error ? (error.cause ?? error.name) : "",
			);
		const message = isKnown ? error.message : INTERNAL_ERROR;
		await finishSync(connectionId, {
			error: message,
			isKeyProblem: isKnown && error.isKeyProblem,
		});
		return { ...empty, error: message };
	}
}
