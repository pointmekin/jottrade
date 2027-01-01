import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { accountInUse } from "@/db/portfolios";
import {
	aiConnectionAccounts,
	aiConnections,
	brokerConnections,
	portfolios,
} from "@/db/schema";
import { siteOf } from "@/lib/ai-connection";
import { DEFAULT_CURRENCY } from "@/lib/currency";
import { groupBy } from "@/lib/group-by";

/** One question of a trader is about five requests, so this leaves room for a long talk. */
export const REQUESTS_PER_MINUTE = 120;

const ownedConnection = (userId: string, id: string) =>
	and(eq(aiConnections.id, id), eq(aiConnections.userId, userId));

export type NewConnection = {
	userId: string;
	clientId: string;
	name: string;
	timeZone: string;
	accountIds: number[];
	readsNotes: boolean;
};

/** Refuses the whole choice when one account is not of this user, is the sample account, or is archived. */
export async function createConnection({
	accountIds,
	...connection
}: NewConnection) {
	const chosen = [...new Set(accountIds)];
	const owned = await db
		.select({ id: portfolios.id })
		.from(portfolios)
		.where(
			and(
				eq(portfolios.userId, connection.userId),
				inArray(portfolios.id, chosen),
				eq(portfolios.isSample, false),
				accountInUse,
			),
		);
	if (chosen.length === 0 || owned.length !== chosen.length)
		throw new Error("Account not found.");
	const id = randomUUID();
	await db.batch([
		db.insert(aiConnections).values({ id, ...connection }),
		db
			.insert(aiConnectionAccounts)
			.values(chosen.map((portfolioId) => ({ connectionId: id, portfolioId }))),
	]);
	return id;
}

export async function hasConnection(userId: string, id: string) {
	const rows = await db
		.select({ id: aiConnections.id })
		.from(aiConnections)
		.where(ownedConnection(userId, id));
	return rows.length > 0;
}

const isWindowOpen = sql`${aiConnections.windowStartedAt} > now() - interval '1 minute'`;

/**
 * Finds the connection of a request and counts the request, in one statement, so parallel requests
 * and copies of the server share one limit. Undefined when the trader ended the connection.
 */
export async function countRequest(userId: string, id: string) {
	const [connection] = await db
		.update(aiConnections)
		.set({
			lastUsedAt: sql`now()`,
			requestCount: sql`case when ${isWindowOpen} then ${aiConnections.requestCount} + 1 else 1 end`,
			windowStartedAt: sql`case when ${isWindowOpen} then ${aiConnections.windowStartedAt} else now() end`,
		})
		.where(ownedConnection(userId, id))
		.returning({
			id: aiConnections.id,
			userId: aiConnections.userId,
			timeZone: aiConnections.timeZone,
			readsNotes: aiConnections.readsNotes,
			requestCount: aiConnections.requestCount,
			retryAfter: sql<number>`greatest(1, ceil(extract(epoch from ${aiConnections.windowStartedAt} + interval '1 minute' - now())))::int`,
		});
	return connection;
}

export type AiConnection = {
	id: string;
	userId: string;
	timeZone: string;
	readsNotes: boolean;
};

/** The accounts that the trader chose, as they are now, with the archived ones. `chooseAccount` refuses those. It also asks for the owner, and never gives the sample account. */
export async function readChosenAccounts({ id, userId }: AiConnection) {
	const rows = await db
		.select({
			id: portfolios.id,
			name: portfolios.name,
			kind: portfolios.kind,
			archivedAt: portfolios.archivedAt,
			currency: portfolios.currency,
			reviewTimezone: portfolios.reviewTimezone,
			dayEndsAt: portfolios.dayEndsAt,
			breakevenWithin: portfolios.breakevenWithin,
			breakevenUnit: portfolios.breakevenUnit,
			brokerConnectionId: brokerConnections.id,
			brokerStatus: brokerConnections.status,
			lastSyncedAt: brokerConnections.lastSyncedAt,
			lastError: brokerConnections.lastError,
		})
		.from(aiConnectionAccounts)
		.innerJoin(
			portfolios,
			and(
				eq(portfolios.id, aiConnectionAccounts.portfolioId),
				eq(portfolios.userId, userId),
				eq(portfolios.isSample, false),
			),
		)
		.leftJoin(
			brokerConnections,
			eq(brokerConnections.portfolioId, portfolios.id),
		)
		.where(eq(aiConnectionAccounts.connectionId, id))
		.orderBy(desc(portfolios.isDefault), asc(portfolios.id));
	return rows.map((row) => ({
		...row,
		currency: row.currency ?? DEFAULT_CURRENCY,
	}));
}

export type ChosenAccount = Awaited<
	ReturnType<typeof readChosenAccounts>
>[number];

export async function listConnections(userId: string) {
	const [connections, accounts] = await Promise.all([
		db
			.select({
				id: aiConnections.id,
				clientId: aiConnections.clientId,
				name: aiConnections.name,
				readsNotes: aiConnections.readsNotes,
				createdAt: aiConnections.createdAt,
				lastUsedAt: aiConnections.lastUsedAt,
			})
			.from(aiConnections)
			.where(eq(aiConnections.userId, userId))
			.orderBy(desc(aiConnections.createdAt), asc(aiConnections.id)),
		db
			.select({
				connectionId: aiConnectionAccounts.connectionId,
				name: portfolios.name,
				archivedAt: portfolios.archivedAt,
			})
			.from(aiConnectionAccounts)
			.innerJoin(
				portfolios,
				eq(portfolios.id, aiConnectionAccounts.portfolioId),
			)
			.where(eq(portfolios.userId, userId))
			.orderBy(asc(portfolios.id)),
	]);
	const byConnection = groupBy(accounts, (account) => account.connectionId);
	return connections.map(({ clientId, ...connection }) => ({
		...connection,
		site: siteOf(clientId),
		accounts: (byConnection.get(connection.id) ?? []).map(
			({ name, archivedAt }) => (archivedAt ? `${name} (archived)` : name),
		),
	}));
}

/** The consent and the refresh tokens go with the row. True when the user had this connection. */
export async function endConnection(userId: string, id: string) {
	const ended = await db
		.delete(aiConnections)
		.where(ownedConnection(userId, id))
		.returning({ id: aiConnections.id });
	return ended.length > 0;
}

export const endEveryConnection = (userId: string) =>
	db.delete(aiConnections).where(eq(aiConnections.userId, userId));
