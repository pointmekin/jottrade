import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { credentialScope, encryptBrokerKey } from "@/broker/credentials";
import { createExnessClient } from "@/broker/exness-client";
import { syncConnection } from "@/broker/sync";
import {
	type BrokerConnection,
	insertConnection,
	insertConnectionWithAccount,
	readConnections,
	removeConnection,
	replaceConnectionKey,
	requireOwnedConnection,
	staleConnectionIds,
} from "@/db/broker-connections";
import { requireOwnedPortfolio } from "@/db/portfolios";
import {
	type BrokerConnectionView,
	type BrokerConnectResult,
	type BrokerKeyInput,
	type BrokerSyncResult,
	brokerKeySchema,
	connectBrokerSchema,
} from "@/lib/broker-connection";
import { DEFAULT_CURRENCY } from "@/lib/currency";
import { authMiddleware } from "./auth-middleware";

const ACCOUNT_NAME_LIMIT = 64;
const HINT_LENGTH = 4;

const storedKey = (key: BrokerKeyInput, userId: string, accountId: string) => ({
	encryptedKey: encryptBrokerKey(
		{ apiKey: key.apiKey, privateKey: key.privateKey },
		credentialScope(userId, accountId),
	),
	keyHint: key.apiKey.slice(-HINT_LENGTH),
});

const firstSync = async ({ id, portfolioId }: BrokerConnection) => ({
	...(await syncConnection(id)),
	portfolioId,
});

/** Never selects the key. */
export const getBrokerConnections = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.handler(
		async ({ context }): Promise<BrokerConnectionView[]> =>
			readConnections(context.userId),
	);

/** Reads the account with the key first, so a key that does not work is never saved. */
export const connectBroker = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(connectBrokerSchema)
	.handler(async ({ data, context }): Promise<BrokerConnectResult> => {
		const { userId } = context;
		const account = await createExnessClient(data, data.accountId).account();
		const { currency } = account.settings;
		const values = {
			userId,
			externalAccountId: data.accountId,
			...storedKey(data, userId, data.accountId),
		};
		if (data.portfolioId === null) {
			const created = await insertConnectionWithAccount(
				{
					name: (account.account_name || `Exness ${data.accountId}`).slice(
						0,
						ACCOUNT_NAME_LIMIT,
					),
					isDemo: account.is_demo,
					currency,
				},
				values,
			);
			return firstSync(created);
		}
		const portfolio = await requireOwnedPortfolio(userId, data.portfolioId);
		const reportingCurrency = portfolio.currency ?? DEFAULT_CURRENCY;
		if (reportingCurrency !== currency)
			throw new Error(
				`The Exness account is in ${currency} and ${portfolio.name} is in ${reportingCurrency}. Choose an account in ${currency}, or create a new one.`,
			);
		return firstSync(await insertConnection(portfolio.id, values));
	});

const connectionSchema = z.object({
	connectionId: z.number().int().positive(),
});

export const updateBrokerKey = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(brokerKeySchema.extend(connectionSchema.shape))
	.handler(async ({ data, context }): Promise<BrokerSyncResult> => {
		const { id, externalAccountId } = await requireOwnedConnection(
			context.userId,
			data.connectionId,
		);
		await createExnessClient(data, externalAccountId).account();
		await replaceConnectionKey(
			context.userId,
			id,
			storedKey(data, context.userId, externalAccountId),
		);
		return syncConnection(id);
	});

export const disconnectBroker = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(connectionSchema)
	.handler(async ({ data, context }) => {
		await removeConnection(context.userId, data.connectionId);
	});

export const syncBroker = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(connectionSchema)
	.handler(async ({ data, context }): Promise<BrokerSyncResult> => {
		const { id } = await requireOwnedConnection(
			context.userId,
			data.connectionId,
		);
		return syncConnection(id);
	});

/** Syncs what an open page needs: the active connections whose last sync is old. */
export const syncStaleBrokers = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.handler(async ({ context }): Promise<BrokerSyncResult[]> => {
		const ids = await staleConnectionIds(context.userId);
		return Promise.all(ids.map(syncConnection));
	});
