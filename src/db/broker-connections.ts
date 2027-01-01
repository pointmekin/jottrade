import Decimal from "decimal.js";
import {
	and,
	asc,
	eq,
	gt,
	inArray,
	isNotNull,
	isNull,
	lt,
	not,
	or,
	sql,
} from "drizzle-orm";
import { db } from "@/db";
import { accountInUse, lockPortfolioInCurrency } from "@/db/portfolios";
import {
	brokerConnections,
	cashFlows,
	importBatches,
	portfolios,
	trades,
} from "@/db/schema";
import { liveTrade, positionRow } from "@/db/trade-filter";
import { isDivisionByZero, isUniqueViolation } from "@/db/unique-violation";
import { AccountKind } from "@/lib/account";
import { BROKER_INFO, type Broker } from "@/lib/broker";
import {
	BROKER_SYNC_STALE_MS,
	type BrokerAccountSnapshot,
	BrokerConnectionStatus,
	type BrokerConnectionView,
} from "@/lib/broker-connection";
import { ImportKind } from "@/lib/import-batch";
import { TradeStatus } from "@/lib/trade";

export type BrokerConnection = typeof brokerConnections.$inferSelect;

/** Longer than a sync can run, so a crashed sync does not lock the account. */
const LEASE = sql`now() - interval '6 minutes'`;

const owned = (userId: string, connectionId: number) =>
	and(
		eq(brokerConnections.id, connectionId),
		eq(brokerConnections.userId, userId),
	);

export async function requireOwnedConnection(
	userId: string,
	connectionId: number,
): Promise<BrokerConnection> {
	const [connection] = await db
		.select()
		.from(brokerConnections)
		.where(owned(userId, connectionId));
	if (!connection) throw new Error("Connection not found.");
	return connection;
}

type NewConnection = Pick<
	BrokerConnection,
	"userId" | "broker" | "externalAccountId" | "encryptedKey" | "keyHint"
>;

/** The database error text holds the query values, so it must not reach the browser. */
const connectionError = (error: unknown, broker: Broker) =>
	new Error(
		isUniqueViolation(error)
			? `This ${BROKER_INFO[broker].name} account or JotTrade account already has a connection.`
			: "JotTrade could not save the connection. Try again.",
	);

export async function insertConnection(
	{ portfolioId, currency }: { portfolioId: number; currency: string },
	values: NewConnection,
): Promise<BrokerConnection> {
	const [, [created]] = await db
		.batch([
			lockPortfolioInCurrency(values.userId, portfolioId, currency),
			db
				.insert(brokerConnections)
				.values({ ...values, portfolioId })
				.returning(),
		])
		.catch((error: unknown) => {
			if (isDivisionByZero(error))
				throw new Error(
					"The JotTrade account changed while you connected it. Try again.",
				);
			throw connectionError(error, values.broker);
		});
	return created;
}

/** Creates the JotTrade account and its connection together, so a failure leaves neither. */
export async function insertConnectionWithAccount(
	account: { name: string; isDemo: boolean; currency: string },
	values: NewConnection,
): Promise<BrokerConnection> {
	const { rows } = await db.execute<{ id: number }>(
		sql`SELECT nextval(pg_get_serial_sequence('portfolios','id'))::int AS id`,
	);
	const portfolioId = rows[0].id;
	const [, [created]] = await db
		.batch([
			db.insert(portfolios).values({
				id: portfolioId,
				userId: values.userId,
				name: account.name,
				description: `Synced from ${BROKER_INFO[values.broker].name}`,
				kind: account.isDemo ? AccountKind.Demo : AccountKind.Real,
				currency: account.currency,
				isDefault: false,
			}),
			db
				.insert(brokerConnections)
				.values({ ...values, portfolioId })
				.returning(),
		])
		.catch((error: unknown) => {
			throw connectionError(error, values.broker);
		});
	return created;
}

export async function replaceConnectionKey(
	userId: string,
	connectionId: number,
	key: Pick<BrokerConnection, "encryptedKey" | "keyHint">,
) {
	const [updated] = await db
		.update(brokerConnections)
		.set({ ...key, status: BrokerConnectionStatus.Active, lastError: null })
		.where(owned(userId, connectionId))
		.returning();
	if (!updated) throw new Error("Connection not found.");
	return updated;
}

/** Removes the key, the ledger and undecided reviews. The journal records stay. */
export async function removeConnection(userId: string, connectionId: number) {
	const results = await db.batch([
		db
			.delete(importBatches)
			.where(
				and(
					eq(importBatches.userId, userId),
					eq(importBatches.brokerConnectionId, connectionId),
					eq(importBatches.state, "staged"),
				),
			),
		db
			.delete(brokerConnections)
			.where(owned(userId, connectionId))
			.returning({ id: brokerConnections.id }),
	]);
	if (!results[1].length) throw new Error("Connection not found.");
}

const ofAccountInUse = () =>
	inArray(
		brokerConnections.portfolioId,
		db.select({ id: portfolios.id }).from(portfolios).where(accountInUse),
	);

export async function isConnectionArchived(connectionId: number) {
	const rows = await db
		.select({ id: brokerConnections.id })
		.from(brokerConnections)
		.where(and(eq(brokerConnections.id, connectionId), not(ofAccountInUse())));
	return rows.length > 0;
}

/** Ends the lease of a sync that the archive of its account stopped. It is no failure, so the connection keeps its state. */
export const releaseSync = (connectionId: number) =>
	db
		.update(brokerConnections)
		.set({ syncStartedAt: null })
		.where(eq(brokerConnections.id, connectionId));

/** Takes the sync lease. Undefined when another sync of this account runs, or when the account is archived. */
export async function claimSync(
	connectionId: number,
): Promise<BrokerConnection | undefined> {
	const [claimed] = await db
		.update(brokerConnections)
		.set({ syncStartedAt: sql`now()` })
		.where(
			and(
				eq(brokerConnections.id, connectionId),
				ofAccountInUse(),
				or(
					isNull(brokerConnections.syncStartedAt),
					lt(brokerConnections.syncStartedAt, LEASE),
				),
			),
		)
		.returning();
	return claimed;
}

export async function finishSync(
	connectionId: number,
	result:
		| { account: BrokerAccountSnapshot; syncedThrough: Date }
		| { error: string; isKeyProblem: boolean },
) {
	const values =
		"account" in result
			? {
					status: BrokerConnectionStatus.Active,
					account: result.account,
					syncedThrough: result.syncedThrough,
					lastSyncedAt: new Date(),
					lastError: null,
				}
			: {
					lastError: result.error,
					...(result.isKeyProblem && {
						status: BrokerConnectionStatus.KeyRejected,
					}),
				};
	await db
		.update(brokerConnections)
		.set({ ...values, syncStartedAt: null })
		.where(eq(brokerConnections.id, connectionId));
}

/** Active connections of accounts in use whose last sync is old, oldest first. All users without `userId`. */
export async function staleConnectionIds(userId?: string) {
	const rows = await db
		.select({ id: brokerConnections.id })
		.from(brokerConnections)
		.where(
			and(
				userId ? eq(brokerConnections.userId, userId) : undefined,
				eq(brokerConnections.status, BrokerConnectionStatus.Active),
				ofAccountInUse(),
				or(
					isNull(brokerConnections.lastSyncedAt),
					lt(
						brokerConnections.lastSyncedAt,
						new Date(Date.now() - BROKER_SYNC_STALE_MS),
					),
				),
			),
		)
		.orderBy(sql`${brokerConnections.lastSyncedAt} ASC NULLS FIRST`);
	return rows.map((row) => row.id);
}

/** The same sum that an import batch reconciles: closed trades and account entries. */
const journalBalance = sql<string>`(
	COALESCE((SELECT SUM(${trades.netPnl}) FROM ${trades} WHERE ${trades.portfolioId} = ${brokerConnections.portfolioId} AND ${trades.status} = ${TradeStatus.Closed} AND ${positionRow}), 0)
	+ COALESCE((SELECT SUM(${cashFlows.amount}) FROM ${cashFlows} WHERE ${cashFlows.portfolioId} = ${brokerConnections.portfolioId}), 0)
)::text`;
const firstActivity = sql<string | null>`to_char(LEAST(
	(SELECT MIN(${trades.entryDate}) FROM ${trades} WHERE ${trades.portfolioId} = ${brokerConnections.portfolioId} AND ${liveTrade}),
	(SELECT MIN(${cashFlows.occurredAt}) FROM ${cashFlows} WHERE ${cashFlows.portfolioId} = ${brokerConnections.portfolioId})
), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

const balanceDifference = (account: BrokerAccountSnapshot, journal: string) =>
	new Decimal(account.balance)
		.minus(account.openCharges)
		.plus(account.outsideFees ?? 0)
		.minus(journal)
		.toFixed(2);

export async function readConnections(
	userId: string,
): Promise<BrokerConnectionView[]> {
	const [connections, reviews] = await Promise.all([
		db
			.select({
				id: brokerConnections.id,
				broker: brokerConnections.broker,
				portfolioId: brokerConnections.portfolioId,
				portfolioName: portfolios.name,
				isArchived: sql<boolean>`${portfolios.archivedAt} is not null`,
				externalAccountId: brokerConnections.externalAccountId,
				keyHint: brokerConnections.keyHint,
				status: brokerConnections.status,
				account: brokerConnections.account,
				lastSyncedAt: brokerConnections.lastSyncedAt,
				lastError: brokerConnections.lastError,
				journalBalance,
				firstActivity,
			})
			.from(brokerConnections)
			.innerJoin(portfolios, eq(portfolios.id, brokerConnections.portfolioId))
			.where(eq(brokerConnections.userId, userId))
			.orderBy(asc(brokerConnections.id)),
		db
			.select({
				id: importBatches.id,
				connectionId: importBatches.brokerConnectionId,
				kind: importBatches.kind,
				rows: sql<number>`jsonb_array_length(${importBatches.rows})`,
			})
			.from(importBatches)
			.where(
				and(
					eq(importBatches.userId, userId),
					eq(importBatches.state, "staged"),
					isNotNull(importBatches.brokerConnectionId),
					gt(importBatches.expiresAt, sql`now()`),
				),
			),
	]);
	return connections.map(
		({ journalBalance: journal, firstActivity: first, ...row }) => ({
			...row,
			lastSyncedAt: row.lastSyncedAt?.toISOString() ?? null,
			reviews: reviews
				.filter((review) => review.connectionId === row.id)
				.map(({ id, kind, rows }) => ({
					id,
					rows,
					kind:
						kind === ImportKind.Trades
							? ImportKind.Trades
							: ImportKind.Adjustments,
				})),
			balanceDifference: row.account
				? balanceDifference(row.account, journal)
				: null,
			firstActivityAt: first,
		}),
	);
}
