import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { credentialScope, encryptBrokerKey } from "@/broker/credentials";
import { brokerProviders, syncConnection } from "@/broker/sync";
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
import { requireImportAccount, requireOwnedPortfolio } from "@/db/portfolios";
import { readOpenPosition } from "@/db/position-prices";
import { BROKER_INFO } from "@/lib/broker";
import {
	type BrokerConnectionView,
	type BrokerConnectResult,
	type BrokerKeyInput,
	type BrokerSyncResult,
	connectBrokerSchema,
} from "@/lib/broker-connection";
import { DEFAULT_CURRENCY } from "@/lib/currency";
import type { OpenPositionPrice } from "@/lib/open-position";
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
		if (data.portfolioId !== null)
			await requireImportAccount(userId, data.portfolioId);
		const { externalAccountId, name, isDemo, currency } = await brokerProviders[
			data.broker
		].identify(data, data.accountId);
		const values = {
			userId,
			broker: data.broker,
			externalAccountId,
			...storedKey(data, userId, externalAccountId),
		};
		if (data.portfolioId === null)
			return firstSync(
				await insertConnectionWithAccount(
					{ name: name.slice(0, ACCOUNT_NAME_LIMIT), isDemo, currency },
					values,
				),
			);
		const portfolio = await requireOwnedPortfolio(userId, data.portfolioId);
		const reportingCurrency = portfolio.currency ?? DEFAULT_CURRENCY;
		if (reportingCurrency !== currency)
			throw new Error(
				`The ${BROKER_INFO[data.broker].name} account is in ${currency} and ${portfolio.name} is in ${reportingCurrency}. Choose an account in ${currency}, or create a new one.`,
			);
		return firstSync(
			await insertConnection({ portfolioId: portfolio.id, currency }, values),
		);
	});

const connectionSchema = z.object({
	connectionId: z.number().int().positive(),
});

const updateKeySchema = connectionSchema.extend({
	apiKey: z.string().trim().min(8).max(256),
	privateKey: z.string().trim().min(1).max(1024),
});

export const updateBrokerKey = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(updateKeySchema)
	.handler(async ({ data, context }): Promise<BrokerSyncResult> => {
		const { id, broker, externalAccountId } = await requireOwnedConnection(
			context.userId,
			data.connectionId,
		);
		const account = await brokerProviders[broker].identify(
			data,
			externalAccountId,
		);
		if (account.externalAccountId !== externalAccountId)
			throw new Error(
				`This key belongs to another ${BROKER_INFO[broker].name} account. Use a key of the connected account.`,
			);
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

export const getOpenPosition = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(
		z.object({
			portfolioId: z.number().int().positive(),
			tradeId: z.number().int().positive(),
		}),
	)
	.handler(
		async ({ data, context }): Promise<OpenPositionPrice | null> =>
			readOpenPosition(context.userId, data.portfolioId, data.tradeId),
	);
