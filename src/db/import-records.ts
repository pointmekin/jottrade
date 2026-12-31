import {
	and,
	asc,
	eq,
	inArray,
	isNull,
	notInArray,
	or,
	type SQL,
	sql,
} from "drizzle-orm";
import { db } from "@/db";
import {
	cashFlows,
	importIdentities,
	tradeExecutions,
	trades,
} from "@/db/schema";
import { matchBrokerRows, minutesNear } from "@/lib/broker-match";
import type { ImportPreviewRow } from "@/lib/import-batch";
import {
	type BrokerAdjustment,
	type BrokerFill,
	type BrokerTrade,
	ImportKind,
} from "@/lib/import-batch";
import {
	type ExistingImportRecord,
	type ImportIdentity,
	matchImportRows,
} from "@/lib/import-matching";
import { BROKER_SYNC_SOURCES, removedTicketKey } from "@/lib/import-record";
import { matchStatementRows } from "@/lib/statement-match";
import { TradeStatus } from "@/lib/trade";

/** Without the other large columns, which are most of a stored trade. */
const TRADE_COLUMNS = {
	id: trades.id,
	editRevision: trades.editRevision,
	symbol: trades.symbol,
	side: trades.side,
	status: trades.status,
	entryDate: trades.entryDate,
	entryPrice: trades.entryPrice,
	quantity: trades.quantity,
	exitDate: trades.exitDate,
	exitPrice: trades.exitPrice,
	fees: trades.fees,
	netPnl: trades.netPnl,
	returnPercent: trades.returnPercent,
	brokerSource: trades.brokerSource,
	brokerTicket: trades.brokerTicket,
	brokerProfit: trades.brokerProfit,
	brokerCommission: trades.brokerCommission,
	brokerSwap: trades.brokerSwap,
	brokerCloseReason: trades.brokerCloseReason,
	importHash: trades.importHash,
	notes: trades.notes,
	initialRiskAmount: trades.initialRiskAmount,
	initialRiskSnapshot: trades.initialRiskSnapshot,
	pnlCalculationSnapshot: trades.pnlCalculationSnapshot,
	groupedIntoId: trades.groupedIntoId,
	deletedAt: trades.deletedAt,
	executionCount: trades.executionCount,
};

export function storedTradeSnapshot(
	row: Pick<
		typeof trades.$inferSelect,
		Exclude<keyof typeof TRADE_COLUMNS, "deletedAt" | "executionCount">
	>,
): BrokerTrade {
	return {
		kind: ImportKind.Trades,
		symbol: row.symbol,
		side: row.side,
		status: row.status ?? "OPEN",
		entryDate: row.entryDate.toISOString(),
		entryPrice: row.entryPrice ?? "0",
		quantity: row.quantity ?? "0",
		exitDate: row.exitDate?.toISOString() ?? null,
		exitPrice: row.exitPrice,
		fees: row.fees ?? "0",
		netPnl: row.netPnl,
		returnPercent: row.returnPercent,
		brokerSource: row.brokerSource,
		brokerTicket: row.brokerTicket,
		brokerProfit: row.brokerProfit,
		brokerCommission: row.brokerCommission,
		brokerSwap: row.brokerSwap,
		brokerCloseReason: row.brokerCloseReason,
		importHash: row.importHash,
		pnlCalculation: row.pnlCalculationSnapshot,
	};
}
export function storedAdjustmentSnapshot(
	row: typeof cashFlows.$inferSelect,
): BrokerAdjustment {
	return {
		kind: ImportKind.Adjustments,
		occurredAt: row.occurredAt.toISOString(),
		amount: row.amount,
		entryKind: row.kind,
		brokerSource: row.brokerSource,
		brokerAdjustment: row.brokerAdjustment,
		importHash: row.importHash,
	};
}
/** The fills of the trades that have them. Most trades have none. */
async function loadFills(userId: string, tradeIds: number[]) {
	const fills = new Map<number, BrokerFill[]>();
	if (!tradeIds.length) return fills;
	const stored = await db
		.select()
		.from(tradeExecutions)
		.where(
			and(
				eq(tradeExecutions.userId, userId),
				inArray(tradeExecutions.tradeId, tradeIds),
			),
		)
		.orderBy(asc(tradeExecutions.executedAt), asc(tradeExecutions.sequence));
	for (const row of stored) {
		const group = fills.get(row.tradeId) ?? [];
		fills.set(row.tradeId, group);
		group.push({
			kind: row.kind,
			executedAt: row.executedAt.toISOString(),
			price: row.price,
			quantity: row.quantity,
			fees: row.fees,
			exitQuoteToAccountRate: row.exitQuoteToAccountRate,
			realizedPnl: row.realizedPnl,
			sourceTradeId: row.sourceTradeId,
		});
	}
	return fills;
}

async function loadExisting(
	userId: string,
	portfolioId: number,
	kind: ImportKind,
	needed?: SQL,
): Promise<ExistingImportRecord[]> {
	if (kind === ImportKind.Trades) {
		const stored = await db
			.select(TRADE_COLUMNS)
			.from(trades)
			.where(
				and(
					eq(trades.userId, userId),
					eq(trades.portfolioId, portfolioId),
					needed,
				),
			)
			.orderBy(trades.id);
		const fills = await loadFills(
			userId,
			stored.flatMap(({ id, executionCount }) => (executionCount ? [id] : [])),
		);
		return stored.map((row) => ({
			id: row.id,
			revision: row.editRevision,
			snapshot: fills.has(row.id)
				? { ...storedTradeSnapshot(row), fills: fills.get(row.id) }
				: storedTradeSnapshot(row),
			importHash: row.importHash,
			notes: row.notes,
			initialRiskAmount: row.initialRiskAmount,
			initialRiskSnapshot: row.initialRiskSnapshot,
			isGroupedLeg: row.groupedIntoId !== null,
			isInBin: row.deletedAt !== null,
			reason: "Existing trade",
		}));
	}
	const stored = await db
		.select()
		.from(cashFlows)
		.where(
			and(
				eq(cashFlows.userId, userId),
				eq(cashFlows.portfolioId, portfolioId),
				needed,
			),
		)
		.orderBy(cashFlows.id);
	return stored.map((row) => ({
		id: row.id,
		revision: row.editRevision,
		snapshot: storedAdjustmentSnapshot(row),
		importHash: row.importHash,
		notes: row.note,
		reason: "Existing adjustment",
	}));
}

async function loadIdentities(
	userId: string,
	portfolioId: number,
	kind: ImportKind,
	needed?: SQL,
): Promise<ImportIdentity[]> {
	const aliases = await db
		.select()
		.from(importIdentities)
		.where(
			and(
				eq(importIdentities.userId, userId),
				eq(importIdentities.portfolioId, portfolioId),
				eq(importIdentities.kind, kind),
				needed,
			),
		);
	return aliases.map((alias) => ({
		fingerprint: alias.fingerprint,
		sourceFingerprint: alias.sourceFingerprint,
		occurrence: alias.occurrence,
		recordId: alias.tradeId ?? alias.cashFlowId,
		state: alias.state,
	}));
}

/** What the account has, and what each import recorded. */
export async function loadRecorded(
	userId: string,
	portfolioId: number,
	kind: ImportKind,
) {
	const existing = await loadExisting(userId, portfolioId, kind);
	// Identities last, so a commit between the two reads shows as recorded.
	// react-doctor-disable-next-line react-doctor/server-sequential-independent-await
	const identities = await loadIdentities(userId, portfolioId, kind);
	return { existing, identities };
}

export async function loadImportMatches(
	userId: string,
	portfolioId: number,
	kind: ImportKind,
	rows: ImportPreviewRow[],
	match = matchImportRows,
): Promise<ImportPreviewRow[]> {
	const { existing, identities } = await loadRecorded(
		userId,
		portfolioId,
		kind,
	);
	return match(rows, existing, identities);
}

/** The records of a statement against the trades and the account entries together. */
export async function loadStatementMatches(
	userId: string,
	portfolioId: number,
	rows: ImportPreviewRow[],
): Promise<ImportPreviewRow[]> {
	const kinds = Object.values(ImportKind);
	const existing = await Promise.all(
		kinds.map((kind) => loadExisting(userId, portfolioId, kind)),
	);
	// Identities last, so a commit between the two reads shows as recorded.
	// react-doctor-disable-next-line react-doctor/server-sequential-independent-await
	const identities = await Promise.all(
		kinds.map((kind) => loadIdentities(userId, portfolioId, kind)),
	);
	return matchStatementRows(rows, existing.flat(), identities.flat());
}

/** One bound value for any number of items. PostgreSQL limits a query to 65,535 values. */
const itemsOf = (items: (string | number)[]) =>
	sql`(select jsonb_array_elements_text(${JSON.stringify(items)}::jsonb))`;

const SYNC_SOURCES = Object.values(BROKER_SYNC_SOURCES);

/** The records that `matchBrokerRows` can compare with these rows. */
function comparableRecords(kind: ImportKind, rows: ImportPreviewRow[]) {
	if (kind === ImportKind.Adjustments)
		return or(
			isNull(cashFlows.brokerSource),
			notInArray(cashFlows.brokerSource, SYNC_SOURCES),
		);
	const records = rows.flatMap(({ record }) =>
		record?.kind === ImportKind.Trades ? [record] : [],
	);
	const tickets = records.flatMap((record) => record.brokerTicket ?? []);
	const minutes = records.flatMap((record) => minutesNear(record.entryDate));
	return or(
		and(
			inArray(trades.brokerSource, SYNC_SOURCES),
			or(isNull(trades.status), eq(trades.status, TradeStatus.Open)),
			sql`${trades.brokerTicket} in ${itemsOf([...new Set(tickets)])}`,
		),
		and(
			or(
				isNull(trades.brokerSource),
				notInArray(trades.brokerSource, SYNC_SOURCES),
			),
			sql`floor(extract(epoch from ${trades.entryDate}) / 60)::text in ${itemsOf([...new Set(minutes)])}`,
		),
	);
}

const identityKeys = ({ fingerprint, record }: ImportPreviewRow) => {
	const ticket =
		record?.kind === ImportKind.Trades ? record.brokerTicket : null;
	return [
		...(fingerprint ? [fingerprint] : []),
		...(ticket ? [removedTicketKey(ticket)] : []),
	];
};

/** The same step for rows that a broker sync made. */
export async function loadBrokerMatches(
	userId: string,
	portfolioId: number,
	kind: ImportKind,
	rows: ImportPreviewRow[],
): Promise<ImportPreviewRow[]> {
	const loadIdentitiesOf = (items: ImportPreviewRow[]) =>
		loadIdentities(
			userId,
			portfolioId,
			kind,
			sql`${importIdentities.fingerprint} in ${itemsOf(items.flatMap(identityKeys))}`,
		);
	const recorded = await loadIdentitiesOf(rows);
	const known = new Set(recorded.map((item) => item.fingerprint));
	const unknown = rows.filter(
		(row) => row.record && row.fingerprint && !known.has(row.fingerprint),
	);
	// An open position without a change is a known row, so most syncs stop here.
	if (!unknown.length) return matchBrokerRows(rows, [], recorded);
	const existing = await loadExisting(
		userId,
		portfolioId,
		kind,
		comparableRecords(kind, unknown),
	);
	// Again after the trades, so a commit between the reads shows as recorded.
	// react-doctor-disable-next-line react-doctor/server-sequential-independent-await
	const recordedSince = await loadIdentitiesOf(unknown);
	return matchBrokerRows(rows, existing, [...recorded, ...recordedSince]);
}
