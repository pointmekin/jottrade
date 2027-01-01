import type { SavedSymbol } from "./contract";
import {
	fileConflict,
	missingAnswers,
	readFileFacts,
	withProvenFacts,
} from "./csv-facts";
import {
	type BatchFormat,
	type CsvFormat,
	columnsKey,
	FilePlatform,
	hasSameColumns,
	withLabels,
} from "./csv-format";
import { matchFileRows } from "./csv-match";
import { type FileRow, fileTotal, readFileRows } from "./csv-rows";
import { type CsvTable, readCsvRecords, tableOf } from "./csv-table";
import { OpeningQuestion } from "./fill-positions";
import { sha256Hex } from "./hash";
import { type FillRow, readFillRows } from "./ibkr-rows";
import {
	ImportAction,
	ImportKind,
	type ImportPreviewRow,
	type LeftOut,
	LeftOut as Reason,
} from "./import-batch";
import type { ExistingImportRecord, ImportIdentity } from "./import-matching";
import {
	fileSourceName,
	platformSourceName,
	recordFingerprint,
	rowFingerprint,
} from "./import-record";
import { mt5Total } from "./mt5-rows";

const LEFT_OUT_REASON: Record<LeftOut, string> = {
	[Reason.Cancelled]: "Left out: this order was cancelled.",
	[Reason.NotFilled]: "Left out: this order is not filled.",
	[Reason.OtherAccount]: "Left out: this row belongs to another account.",
	[Reason.Side]: "Left out: you said that this side is not a trade.",
	[Reason.Total]: "Left out: this is a total or a note at the end of the file.",
	[Reason.Option]:
		"Left out: this is an option, and JotTrade does not import options yet.",
	[Reason.Conversion]:
		"Left out: this changes one currency into another. The file does not say what it opens or closes.",
	[Reason.OtherCurrency]:
		"Left out: this fill is in another currency. Import the file again into an account in that currency.",
	[Reason.UnknownAsset]:
		"Left out: JotTrade does not import this kind of product.",
};

export type FileScope = {
	userId: string;
	portfolioId: number;
	accountCurrency: string;
	savedSymbols: SavedSymbol[];
};

type ReadRow = FileRow & Pick<FillRow, "question" | "reason">;

function firstAction({ record, leftOut, question }: ReadRow) {
	if (leftOut) return ImportAction.Exclude;
	if (question === OpeningQuestion.Unopened) return ImportAction.Ambiguous;
	return record ? ImportAction.Insert : ImportAction.Error;
}
function firstReason({ record, leftOut, reason }: ReadRow) {
	if (leftOut) return LEFT_OUT_REASON[leftOut];
	return record
		? "A new trade."
		: (reason ?? "JotTrade cannot read this row. Repair it or leave it out.");
}

async function previewRow(
	{ userId, portfolioId }: FileScope,
	row: ReadRow,
	original: ImportPreviewRow["source"] = row.source,
): Promise<ImportPreviewRow> {
	return {
		...row,
		sourceFingerprint: await rowFingerprint(userId, portfolioId, original),
		fingerprint: row.record
			? await recordFingerprint(userId, portfolioId, row.record)
			: null,
		legacyHash: null,
		candidates: [],
		occurrence: 0,
		targetId: null,
		expectedRevision: null,
		action: firstAction(row),
		reason: firstReason(row),
	};
}

/** Reads the rows of a table. The original row keeps its identity after a repair. */
export async function parseFileTable(
	scope: FileScope,
	table: CsvTable,
	format: CsvFormat,
	originals: ImportPreviewRow["source"][] = [],
) {
	const { accountCurrency, savedSymbols } = scope;
	const source = format.platform
		? platformSourceName(format.platform)
		: fileSourceName(await sha256Hex(columnsKey(format.labels)));
	const read = readFileRows(table, format, {
		accountCurrency,
		savedSymbols,
		source,
	});
	const rows = await Promise.all(
		read.map((row, index) => previewRow(scope, row, originals[index])),
	);
	if (format.platform === FilePlatform.MetaTrader5)
		// The total comes from the deals of the report, so it is not a row of the trader.
		return {
			rows: rows.filter((row) => row.leftOut !== Reason.Total),
			total: mt5Total(read, format),
		};
	return { rows, total: fileTotal(read, format) };
}

type SourceFile = { csv: string; headerRow: number; format: CsvFormat };

/** The table and how to read it. It stops while an answer is missing. */
function openSource(file: SourceFile) {
	const table = tableOf(readCsvRecords(file.csv), file.headerRow);
	if (!hasSameColumns(table.labels, file.format.labels))
		throw Error("The columns of this file changed. Match them again.");
	const matched = withLabels(file.format, table.labels);
	const facts = readFileFacts(table, matched);
	const conflict = fileConflict(facts);
	if (conflict) throw Error(conflict);
	const format = withProvenFacts(matched, facts);
	const missing = missingAnswers(format, facts);
	if (missing.length) throw Error(`Still needed: ${missing.join(", ")}.`);
	return { table, format };
}

type ParsedSource = {
	rows: ImportPreviewRow[];
	format: Omit<BatchFormat, "name">;
};

/** Reads a file with the columns that the trader matched. */
export async function parseFileSource(
	scope: FileScope,
	file: SourceFile,
): Promise<ParsedSource> {
	const { table, format } = openSource(file);
	const { rows, total } = await parseFileTable(scope, table, format);
	return { rows, format: { ...format, total } };
}

/**
 * Reads a file of single fills. It needs the journal first, because a position that is open there
 * goes on in this file.
 */
export async function matchFillSource(
	scope: FileScope,
	file: SourceFile & { platform: FilePlatform },
	existing: ExistingImportRecord[],
	identities: ImportIdentity[],
): Promise<ParsedSource> {
	const { accountCurrency, savedSymbols } = scope;
	const { table, format } = openSource(file);
	const { rows: read, total } = readFillRows(
		table,
		format,
		{
			accountCurrency,
			savedSymbols,
			source: platformSourceName(file.platform),
		},
		existing.flatMap(({ snapshot }) =>
			snapshot.kind === ImportKind.Trades ? [snapshot] : [],
		),
	);
	const parsed = await Promise.all(read.map((row) => previewRow(scope, row)));
	const rows = matchFileRows(parsed, existing, identities).map((row, index) =>
		// The journal can answer the question, for example with the same trade.
		row.question === OpeningQuestion.IsShort &&
		row.action === ImportAction.Insert
			? {
					...row,
					action: ImportAction.Ambiguous,
					reason: read[index].reason ?? row.reason,
				}
			: row,
	);
	return { rows, format: { ...format, total } };
}
