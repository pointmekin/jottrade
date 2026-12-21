import { and, eq, gt, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import type { BrokerConnection } from "@/db/broker-connections";
import {
	dealIdOf,
	loadKnownEntries,
	loadPendingDeals,
	markDealsProcessed,
} from "@/db/broker-deals";
import { applyImportPlan, createImportBatch } from "@/db/import-batches";
import { loadBrokerMatches } from "@/db/import-records";
import { importBatches } from "@/db/schema";
import {
	BROKER_RECORD_COLUMN,
	buildExnessRows,
	type OpenPosition,
} from "@/lib/exness-rows";
import { sha256Hex } from "@/lib/hash";
import {
	ImportAction,
	ImportKind,
	type ImportPreviewRow,
} from "@/lib/import-batch";
import { buildImportPlan } from "@/lib/import-plan";
import { summarizeImport } from "@/lib/import-reconciliation";
import { parseImportSource } from "@/lib/import-source";
import type { CsvRow } from "@/lib/import-values";
import type { ExnessClient } from "./exness-client";
import { loadContracts, saveOpeningRisk } from "./opening-risk";

const BATCH_NAME = "Exness sync";
const BATCH_ROWS = 1000;

const AUTOMATIC = new Set<ImportAction>([
	ImportAction.Insert,
	ImportAction.Correct,
	ImportAction.Adopt,
]);
const NEEDS_REVIEW = new Set<ImportAction>([
	ImportAction.Ambiguous,
	ImportAction.Error,
]);

const withRowNumbers = (rows: ImportPreviewRow[]) =>
	rows.map((row, index) => ({ ...row, rowNumber: index + 2 }));

const recordIdOf = (row: ImportPreviewRow) => row.source[BROKER_RECORD_COLUMN];

async function matchRows(
	connection: BrokerConnection,
	currency: string,
	kind: ImportKind,
	source: CsvRow[],
) {
	if (!source.length) return [];
	const { userId, portfolioId } = connection;
	const fields = [...new Set(source.flatMap((row) => Object.keys(row)))];
	return loadBrokerMatches(
		userId,
		portfolioId,
		kind,
		await parseImportSource(
			userId,
			portfolioId,
			kind,
			currency,
			source,
			fields,
		),
	);
}

const batchValues = async (
	connection: BrokerConnection,
	currency: string,
	kind: ImportKind,
	rows: ImportPreviewRow[],
) => ({
	userId: connection.userId,
	portfolioId: connection.portfolioId,
	brokerConnectionId: connection.id,
	kind,
	fileName: BATCH_NAME,
	fileHash: await sha256Hex(
		JSON.stringify(rows.map((row) => [row.source, row.reason])),
	),
	sourceCurrency: currency,
	rows,
});

async function applyRows(
	connection: BrokerConnection,
	currency: string,
	kind: ImportKind,
	matched: ImportPreviewRow[],
	client: ExnessClient,
) {
	const automatic = matched.filter((row) => AUTOMATIC.has(row.action));
	const contracts = await loadContracts(client, automatic);
	for (let start = 0; start < automatic.length; start += BATCH_ROWS) {
		const rows = withRowNumbers(automatic.slice(start, start + BATCH_ROWS));
		const plan = buildImportPlan(rows, []);
		// One batch at a time: each one locks the account and checks its balance.
		// react-doctor-disable-next-line react-doctor/async-await-in-loop
		const batch = await createImportBatch(
			await batchValues(connection, currency, kind, rows),
		);
		try {
			const receipt = await applyImportPlan(
				connection.userId,
				batch,
				plan,
				summarizeImport(rows, plan),
			);
			await saveOpeningRisk(receipt, plan, contracts, connection.userId);
		} catch (error) {
			// A batch that did not apply is not a review. The next sync makes it again.
			await db
				.delete(importBatches)
				.where(
					and(
						eq(importBatches.id, batch.id),
						eq(importBatches.state, "staged"),
					),
				);
			throw error;
		}
	}
	return automatic.length;
}

/** Keeps one open review for each kind, and leaves it alone while its rows are the same. */
async function stageReview(
	connection: BrokerConnection,
	currency: string,
	kind: ImportKind,
	matched: ImportPreviewRow[],
) {
	const rows = withRowNumbers(
		matched.filter((row) => NEEDS_REVIEW.has(row.action)),
	);
	const values = await batchValues(connection, currency, kind, rows);
	const isStaged = and(
		eq(importBatches.brokerConnectionId, connection.id),
		eq(importBatches.kind, kind),
		eq(importBatches.state, "staged"),
	);
	const isCurrent = and(
		isStaged,
		eq(importBatches.fileHash, values.fileHash),
		gt(importBatches.expiresAt, sql`now()`),
	);
	const [current] = rows.length
		? await db
				.select({ id: importBatches.id })
				.from(importBatches)
				.where(isCurrent)
				.limit(1)
		: [];
	await db
		.delete(importBatches)
		.where(and(isStaged, current && ne(importBatches.id, current.id)));
	if (!current && rows.length) await createImportBatch(values);
	return rows;
}

/** Moves the deals that the journal does not have from the ledger into the journal. */
export async function importLedger(
	connection: BrokerConnection,
	currency: string,
	openPositions: OpenPosition[],
	client: ExnessClient,
) {
	const deals = await loadPendingDeals(
		connection.id,
		openPositions.map((position) => position.positionId),
	);
	const positionIds = [
		...new Set(deals.flatMap((deal) => deal.positionId ?? [])),
	];
	const rows = buildExnessRows({
		accountId: connection.externalAccountId,
		deals,
		openPositions,
		knownEntries: await loadKnownEntries(
			connection.userId,
			connection.portfolioId,
			positionIds,
		),
	});
	const counts = { [ImportKind.Trades]: 0, [ImportKind.Adjustments]: 0 };
	const review: ImportPreviewRow[] = [];
	for (const [kind, source] of [
		[ImportKind.Trades, rows.trades],
		[ImportKind.Adjustments, rows.adjustments],
	] as const) {
		// Each kind changes the balance that the next one checks.
		// react-doctor-disable-next-line react-doctor/async-await-in-loop
		const matched = await matchRows(connection, currency, kind, source);
		counts[kind] = await applyRows(connection, currency, kind, matched, client);
		review.push(...(await stageReview(connection, currency, kind, matched)));
	}
	const undecided = new Set(review.map((row) => dealIdOf(recordIdOf(row))));
	await markDealsProcessed(
		connection.id,
		deals.map((deal) => deal.dealId).filter((id) => !undecided.has(id)),
	);
	return {
		trades: counts[ImportKind.Trades],
		accountEntries: counts[ImportKind.Adjustments],
		needsReview: review.length,
		openCharges: rows.openCharges,
	};
}
