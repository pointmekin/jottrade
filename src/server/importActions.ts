import { createServerFn } from "@tanstack/react-start";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { recordReviewDecisions } from "@/db/broker-deals";
import {
	accountImportHistory,
	applyImportPlan,
	createImportBatch,
	discardExpiredImportStages,
	importReceipt,
	previewImportUndo,
	requireImportBatch,
	requireImportHead,
	undoImport,
} from "@/db/import-batches";
import {
	loadBrokerMatches,
	loadImportMatches,
	loadRecorded,
} from "@/db/import-records";
import { requireImportAccount, requireOwnedPortfolio } from "@/db/portfolios";
import { loadSavedSymbols } from "@/db/saved-symbols";
import { importBatches } from "@/db/schema";
import { BROKER_NAME_COLUMN, BROKER_RECORD_COLUMN } from "@/lib/broker-ledger";
import {
	type BatchFormat,
	csvFormatSchema,
	formatNameSchema,
	RowKind,
} from "@/lib/csv-format";
import { matchFileRows } from "@/lib/csv-match";
import {
	matchFillSource,
	parseFileSource,
	parseFileTable,
} from "@/lib/csv-source";
import { DEFAULT_CURRENCY } from "@/lib/currency";
import { sha256Hex } from "@/lib/hash";
import {
	ImportAction,
	ImportKind,
	type ImportPreviewRow,
} from "@/lib/import-batch";
import { buildImportPlan } from "@/lib/import-plan";
import { summarizeImport } from "@/lib/import-reconciliation";
import {
	MAX_IMPORT_BYTES,
	parseImportSource,
	readImportCsv,
} from "@/lib/import-source";
import type { CsvRow } from "@/lib/import-values";
import { authMiddleware } from "./auth-middleware";

/** The broker and its record ID identify the row, so a repair cannot change them. */
const keepBrokerIdentity = (repaired: CsvRow, original: CsvRow): CsvRow =>
	original[BROKER_RECORD_COLUMN]
		? {
				...repaired,
				[BROKER_RECORD_COLUMN]: original[BROKER_RECORD_COLUMN],
				[BROKER_NAME_COLUMN]: original[BROKER_NAME_COLUMN],
			}
		: repaired;

const batchIdSchema = z.object({ batchId: z.uuid() });
const scopeSchema = z.object({ portfolioId: z.number().int().positive() });
const sourceSchema = scopeSchema.extend({
	kind: z.enum(ImportKind),
	fileName: z.string().trim().min(1).max(255),
	csv: z.string().min(1).max(MAX_IMPORT_BYTES),
	sourceCurrency: z.string().regex(/^[A-Z]{3}$/),
	/** The columns that the trader matched, for a file that JotTrade does not know. */
	matched: z
		.object({
			headerRow: z.number().int().positive(),
			format: csvFormatSchema,
			name: formatNameSchema.nullable(),
		})
		.optional(),
});

async function readSource(
	userId: string,
	data: z.infer<typeof sourceSchema>,
): Promise<{ rows: ImportPreviewRow[]; format: BatchFormat | null }> {
	const { portfolioId, kind, sourceCurrency, csv, matched } = data;
	if (!matched) {
		const { rows, fields } = readImportCsv(csv);
		const parsed = await parseImportSource(
			userId,
			portfolioId,
			kind,
			sourceCurrency,
			rows,
			fields,
		);
		return {
			rows: await loadImportMatches(userId, portfolioId, kind, parsed),
			format: null,
		};
	}
	const { name, ...file } = matched;
	const scope = {
		userId,
		portfolioId,
		accountCurrency: sourceCurrency,
		savedSymbols: await loadSavedSymbols(userId),
	};
	const { platform, rowKind } = file.format;
	if (platform && rowKind === RowKind.Fills) {
		const { existing, identities } = await loadRecorded(
			userId,
			portfolioId,
			ImportKind.Trades,
		);
		const { rows, format } = await matchFillSource(
			scope,
			{ csv, platform, ...file },
			existing,
			identities,
		);
		return { rows, format: { ...format, name } };
	}
	const { rows, format } = await parseFileSource(scope, { csv, ...file });
	return {
		rows: await loadImportMatches(
			userId,
			portfolioId,
			ImportKind.Trades,
			rows,
			matchFileRows,
		),
		format: { ...format, name },
	};
}
export const stageImport = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(sourceSchema)
	.handler(async ({ data, context }) => {
		const { userId } = context;
		const portfolio = await requireImportAccount(userId, data.portfolioId);
		if ((portfolio.currency ?? DEFAULT_CURRENCY) !== data.sourceCurrency)
			throw Error(
				"Source currency must match the selected account. No FX conversion is applied.",
			);
		await discardExpiredImportStages(userId);
		const { rows, format } = await readSource(userId, data);
		return importReceipt(
			await createImportBatch({
				userId,
				portfolioId: data.portfolioId,
				kind: format ? ImportKind.Trades : data.kind,
				fileName: data.fileName,
				fileHash: await sha256Hex(data.csv),
				sourceCurrency: data.sourceCurrency,
				rows,
				format,
			}),
		);
	});
/** Reads the repaired cells of a staged batch, and matches the rows again. */
async function repairedRows(
	userId: string,
	batch: typeof importBatches.$inferSelect,
	sources: CsvRow[],
) {
	const { portfolioId, sourceCurrency, format } = batch;
	const kind = z.enum(ImportKind).parse(batch.kind);
	if (format?.rowKind === RowKind.Fills)
		throw Error(
			"This row is made from several fills. Correct the file, then import it again.",
		);
	if (format) {
		const { rows } = await parseFileTable(
			{
				userId,
				portfolioId,
				accountCurrency: sourceCurrency,
				savedSymbols: await loadSavedSymbols(userId),
			},
			{
				labels: format.labels,
				rows: sources.map((source, index) => ({
					rowNumber: batch.rows[index].rowNumber,
					source,
				})),
			},
			format,
			batch.rows.map((row) => row.originalSource ?? row.source),
		);
		return loadImportMatches(userId, portfolioId, kind, rows, matchFileRows);
	}
	const parsed = await parseImportSource(
		userId,
		portfolioId,
		kind,
		sourceCurrency,
		sources,
		[...new Set(sources.flatMap((row) => Object.keys(row)))],
	);
	const match = batch.brokerConnectionId
		? loadBrokerMatches
		: loadImportMatches;
	return match(userId, portfolioId, kind, parsed);
}
export const repairImportRow = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(
		batchIdSchema.extend({
			revision: z.number().int().nonnegative(),
			rowNumber: z.number().int().min(2),
			source: z.record(z.string().max(80), z.string().max(4096)),
		}),
	)
	.handler(async ({ data, context }) => {
		const { userId } = context;
		const batch = await requireImportBatch(userId, data.batchId);
		if (batch.state !== "staged" || batch.expiresAt.getTime() <= Date.now())
			throw Error("This import stage expired or was already applied.");
		if (!batch.rows.some((row) => row.rowNumber === data.rowNumber))
			throw Error("Source record not found.");
		const sources = batch.rows.map((row) =>
			row.rowNumber === data.rowNumber
				? keepBrokerIdentity(data.source, row.source)
				: row.source,
		);
		if (
			new TextEncoder().encode(JSON.stringify(sources)).length >
			MAX_IMPORT_BYTES
		)
			throw Error("Repaired source exceeds 5 MB.");
		const matched = await repairedRows(userId, batch, sources);
		const rows = matched.map((row, index) => ({
			...row,
			originalSource:
				batch.rows[index].originalSource ?? batch.rows[index].source,
		}));
		const [updated] = await db
			.update(importBatches)
			.set({
				rows,
				summary: summarizeImport(rows),
				revision: batch.revision + 1,
			})
			.where(
				and(
					eq(importBatches.id, batch.id),
					eq(importBatches.userId, userId),
					eq(importBatches.state, "staged"),
					eq(importBatches.revision, data.revision),
				),
			)
			.returning();
		if (!updated)
			throw Error("The staged source changed. Reload before repairing.");
		return importReceipt(updated);
	});
const decisionSchema = z.object({
	rowNumber: z.number().int().positive(),
	action: z.enum(ImportAction),
	targetId: z.number().int().positive().optional(),
	expectedRevision: z.number().int().nonnegative().optional(),
});
export const commitImport = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(
		batchIdSchema.extend({
			revision: z.number().int().nonnegative(),
			decisions: z.array(decisionSchema).max(5000),
		}),
	)
	.handler(async ({ data, context }) => {
		const { userId } = context;
		const batch = await requireImportBatch(userId, data.batchId);
		if (batch.state !== "staged") return requireImportHead(userId, batch.id);
		if (batch.revision !== data.revision)
			throw Error("The staged source changed. Refresh before applying.");
		const plan = buildImportPlan(batch.rows, data.decisions);
		const resolved = batch.rows.map((row, index) => ({
			...row,
			action: plan[index].action,
		}));
		await applyImportPlan(userId, batch, plan, summarizeImport(resolved, plan));
		if (batch.brokerConnectionId)
			await recordReviewDecisions(batch, batch.brokerConnectionId, plan);
		return requireImportHead(userId, batch.id);
	});
export const getImportHistory = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(
		scopeSchema.extend({
			cursor: z
				.object({ createdAt: z.iso.datetime(), id: z.uuid() })
				.optional(),
		}),
	)
	.handler(async ({ data, context }) => {
		const { userId } = context;
		await requireOwnedPortfolio(userId, data.portfolioId);
		return accountImportHistory(userId, data.portfolioId, data.cursor);
	});
export const getImportBatch = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(batchIdSchema)
	.handler(async ({ data, context }) =>
		importReceipt(await requireImportBatch(context.userId, data.batchId)),
	);
export const getImportUndoPreview = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(batchIdSchema)
	.handler(async ({ data, context }) =>
		previewImportUndo(context.userId, data.batchId),
	);
export const undoImportBatch = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(batchIdSchema)
	.handler(async ({ data, context }) =>
		undoImport(context.userId, data.batchId),
	);
