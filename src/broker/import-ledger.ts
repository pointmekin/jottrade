import { and, eq, gt, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import type { BrokerConnection } from "@/db/broker-connections";
import { dealIdOf, markDealsProcessed } from "@/db/broker-deals";
import {
	applyImportPlan,
	createImportBatch,
	requireImportBatch,
} from "@/db/import-batches";
import { loadBrokerMatches } from "@/db/import-records";
import { importBatches } from "@/db/schema";
import { BROKER_INFO } from "@/lib/broker";
import { BROKER_RECORD_COLUMN, type LedgerDeal } from "@/lib/broker-ledger";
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
import {
	loadContracts,
	type ReadContract,
	saveOpeningRisk,
} from "./opening-risk";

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
	fileName: `${BROKER_INFO[connection.broker].name} sync`,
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
	readContract: ReadContract | undefined,
) {
	const automatic = matched.filter((row) => AUTOMATIC.has(row.action));
	const contracts = readContract
		? await loadContracts(readContract, automatic)
		: new Map();
	for (let start = 0; start < automatic.length; start += BATCH_ROWS) {
		const rows = withRowNumbers(automatic.slice(start, start + BATCH_ROWS));
		const plan = buildImportPlan(rows, []);
		// One batch at a time: each one locks the account and checks its balance.
		// react-doctor-disable-next-line react-doctor/async-await-in-loop
		const batch = await createImportBatch(
			await batchValues(connection, currency, kind, rows),
		);
		try {
			await applyImportPlan(
				connection.userId,
				batch,
				plan,
				summarizeImport(rows, plan),
			);
			await saveOpeningRisk(
				await requireImportBatch(connection.userId, batch.id),
				plan,
				contracts,
				connection.userId,
			);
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

type LedgerRows = {
	trades: CsvRow[];
	adjustments: CsvRow[];
	/** The deals that the rows come from. */
	deals: LedgerDeal[];
	/** Deals that stay pending until the next sync. */
	heldDealIds?: string[];
	readContract?: ReadContract;
};

/** Moves the rows that the journal does not have into the journal, and marks their deals. */
export async function importLedger(
	connection: BrokerConnection,
	currency: string,
	{ trades, adjustments, deals, heldDealIds = [], readContract }: LedgerRows,
) {
	const counts = { [ImportKind.Trades]: 0, [ImportKind.Adjustments]: 0 };
	const undecidedRows: ImportPreviewRow[] = [];
	let needsReview = 0;
	for (const [kind, source] of [
		[ImportKind.Trades, trades],
		[ImportKind.Adjustments, adjustments],
	] as const) {
		// Each kind changes the balance that the next one checks.
		// react-doctor-disable-next-line react-doctor/async-await-in-loop
		const matched = await matchRows(connection, currency, kind, source);
		counts[kind] = await applyRows(
			connection,
			currency,
			kind,
			matched,
			readContract,
		);
		const review = await stageReview(connection, currency, kind, matched);
		needsReview += review.length;
		// The matcher excludes only the rows of an open position that is in the bin.
		undecidedRows.push(
			...review,
			...matched.filter((row) => row.action === ImportAction.Exclude),
		);
	}
	const undecided = new Set([
		...heldDealIds,
		...undecidedRows.map((row) => dealIdOf(recordIdOf(row))),
	]);
	await markDealsProcessed(
		connection.id,
		deals.map((deal) => deal.dealId).filter((id) => !undecided.has(id)),
	);
	return {
		trades: counts[ImportKind.Trades],
		accountEntries: counts[ImportKind.Adjustments],
		needsReview,
	};
}
