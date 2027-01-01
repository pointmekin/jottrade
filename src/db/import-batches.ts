import { and, desc, eq, lt, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { requireAccountInUse } from "@/db/portfolios";
import { importBatches } from "@/db/schema";
import {
	ImportBatchKind,
	type ImportCommitPlan,
	type ImportOutcome,
	type ImportPreviewRow,
	type ImportReceiptHead,
	type ImportSummary,
} from "@/lib/import-batch";
import { importedLevels } from "@/lib/import-levels";
import { summarizeImport } from "@/lib/import-reconciliation";
import { importFillsSql, undoFillsSql } from "./import-fills-sql";
import { groupedLevelsSql, importLevelsSql } from "./import-levels-sql";
import { importParentLockSql, importScopeLockSql } from "./import-locks";
import { importUndoSql, undoClassificationSql } from "./import-undo-sql";
import { importCommitSql } from "./import-write-sql";

/** Every column except `rows` and `outcomes`, which grow with the file to megabytes. */
const importHeadColumns = {
	id: importBatches.id,
	userId: importBatches.userId,
	portfolioId: importBatches.portfolioId,
	revision: importBatches.revision,
	kind: importBatches.kind,
	state: importBatches.state,
	fileName: importBatches.fileName,
	fileHash: importBatches.fileHash,
	sourceCurrency: importBatches.sourceCurrency,
	parserVersion: importBatches.parserVersion,
	summary: importBatches.summary,
	createdAt: importBatches.createdAt,
	expiresAt: importBatches.expiresAt,
	committedAt: importBatches.committedAt,
	undoneAt: importBatches.undoneAt,
	brokerConnectionId: importBatches.brokerConnectionId,
	format: importBatches.format,
};

export function importReceipt<Row extends { kind: string }>(
	row: Row,
): Omit<Row, "kind"> & { kind: ImportBatchKind } {
	return { ...row, kind: z.enum(ImportBatchKind).parse(row.kind) };
}
const STAGE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export async function createImportBatch(
	batch: Omit<
		typeof importBatches.$inferInsert,
		"id" | "summary" | "expiresAt" | "rows"
	> & { rows: ImportPreviewRow[] },
) {
	const [created] = await db
		.insert(importBatches)
		.values({
			...batch,
			id: crypto.randomUUID(),
			summary: summarizeImport(batch.rows),
			expiresAt: new Date(Date.now() + STAGE_TTL_MS),
		})
		.returning();
	return created;
}

const readableBatch = (userId: string, batchId: string) =>
	and(
		eq(importBatches.id, batchId),
		eq(importBatches.userId, userId),
		or(
			ne(importBatches.state, "staged"),
			sql`${importBatches.expiresAt}>NOW()`,
		),
	);

export async function requireImportBatch(userId: string, batchId: string) {
	const [batch] = await db
		.select()
		.from(importBatches)
		.where(readableBatch(userId, batchId));
	if (!batch) throw Error("Import batch not found.");
	return batch;
}

export async function requireImportHead(
	userId: string,
	batchId: string,
): Promise<ImportReceiptHead> {
	const [batch] = await db
		.select(importHeadColumns)
		.from(importBatches)
		.where(readableBatch(userId, batchId));
	if (!batch) throw Error("Import batch not found.");
	return importReceipt(batch);
}

export async function applyImportPlan(
	userId: string,
	batch: typeof importBatches.$inferSelect,
	plan: ImportCommitPlan[],
	summary: ImportSummary,
) {
	const { portfolioId } = batch;
	const levels = importedLevels(plan);
	const levelWrites = levels.length
		? [
				db.execute(importLevelsSql(userId, portfolioId, batch.id, levels)),
				db.execute(groupedLevelsSql(userId, portfolioId, batch.id)),
			]
		: [];
	const results = await db.batch([
		db.execute(importScopeLockSql(userId, batch.portfolioId)),
		db.execute(importParentLockSql(userId, batch.portfolioId, "trades")),
		db.execute(importParentLockSql(userId, batch.portfolioId, "cash_flows")),
		db.execute(
			importCommitSql(
				userId,
				batch.portfolioId,
				batch.id,
				batch.revision,
				batch.sourceCurrency,
				plan,
				summary,
			),
		),
		db.execute(importFillsSql(userId, portfolioId, batch.id)),
		...levelWrites,
	]);
	if (!results[3].rows.length) {
		const latest = await requireImportHead(userId, batch.id);
		if (latest.state === "staged") {
			await requireAccountInUse(userId, portfolioId);
			throw Error(
				"The import preview changed or expired. Refresh it before applying.",
			);
		}
	}
}
export async function previewImportUndo(userId: string, batchId: string) {
	const batch = await requireImportBatch(userId, batchId);
	const result = await db.execute(
		undoClassificationSql(userId, batch.portfolioId, batchId),
	);
	return result.rows.map((row) => ({
		outcome: row.p as ImportOutcome,
		reason: row.reason as string | null,
	}));
}
export async function undoImport(userId: string, batchId: string) {
	const batch = await requireImportHead(userId, batchId);
	if (batch.state === "undone") return batch;
	const results = await db.batch([
		db.execute(importScopeLockSql(userId, batch.portfolioId)),
		db.execute(importParentLockSql(userId, batch.portfolioId, "trades")),
		db.execute(importParentLockSql(userId, batch.portfolioId, "cash_flows")),
		db.execute(
			importUndoSql(userId, batch.portfolioId, batchId, batch.revision),
		),
		db.execute(undoFillsSql(userId, batch.portfolioId, batchId)),
	]);
	if (!results[3].rows.length)
		throw Error("This batch has not been applied or changed during undo.");
	return requireImportHead(userId, batchId);
}
export async function accountImportHistory(
	userId: string,
	portfolioId: number,
	cursor?: { createdAt: string; id: string },
) {
	const rows = await db
		.select(importHeadColumns)
		.from(importBatches)
		.where(
			and(
				eq(importBatches.userId, userId),
				or(
					ne(importBatches.state, "staged"),
					sql`${importBatches.expiresAt}>NOW()`,
				),
				eq(importBatches.portfolioId, portfolioId),
				cursor
					? or(
							lt(importBatches.createdAt, new Date(cursor.createdAt)),
							and(
								eq(importBatches.createdAt, new Date(cursor.createdAt)),
								lt(importBatches.id, cursor.id),
							),
						)
					: undefined,
			),
		)
		.orderBy(desc(importBatches.createdAt), desc(importBatches.id))
		.limit(50);
	return rows.map((row) => importReceipt({ ...row, rows: [], outcomes: [] }));
}

export async function discardExpiredImportStages(userId: string) {
	await db
		.delete(importBatches)
		.where(
			and(
				eq(importBatches.userId, userId),
				eq(importBatches.state, "staged"),
				sql`${importBatches.expiresAt}<NOW()`,
			),
		);
}
