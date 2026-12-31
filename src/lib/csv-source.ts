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
import { fileTotal, readFileRows } from "./csv-rows";
import { type CsvTable, readCsvRecords, tableOf } from "./csv-table";
import { sha256Hex } from "./hash";
import {
	ImportAction,
	type ImportPreviewRow,
	type LeftOut,
	LeftOut as Reason,
} from "./import-batch";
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
};

export type FileScope = {
	userId: string;
	portfolioId: number;
	accountCurrency: string;
	savedSymbols: SavedSymbol[];
};

/** Reads the rows of a table. The original row keeps its identity after a repair. */
export async function parseFileTable(
	scope: FileScope,
	table: CsvTable,
	format: CsvFormat,
	originals: ImportPreviewRow["source"][] = [],
) {
	const { userId, portfolioId, accountCurrency, savedSymbols } = scope;
	const source = format.platform
		? platformSourceName(format.platform)
		: fileSourceName(await sha256Hex(columnsKey(format.labels)));
	const read = readFileRows(table, format, {
		accountCurrency,
		savedSymbols,
		source,
	});
	const rows = await Promise.all(
		read.map(async (row, index): Promise<ImportPreviewRow> => {
			const { record, leftOut } = row;
			const base = {
				...row,
				sourceFingerprint: await rowFingerprint(
					userId,
					portfolioId,
					originals[index] ?? row.source,
				),
				fingerprint: record
					? await recordFingerprint(userId, portfolioId, record)
					: null,
				legacyHash: null,
				candidates: [],
				occurrence: 0,
				targetId: null,
				expectedRevision: null,
			};
			if (leftOut)
				return {
					...base,
					action: ImportAction.Exclude,
					reason: LEFT_OUT_REASON[leftOut],
				};
			return {
				...base,
				action: record ? ImportAction.Insert : ImportAction.Error,
				reason: record
					? "A new trade."
					: "JotTrade cannot read this row. Repair it or leave it out.",
			};
		}),
	);
	if (format.platform === FilePlatform.MetaTrader5)
		// The total comes from the deals of the report, so it is not a row of the trader.
		return {
			rows: rows.filter((row) => row.leftOut !== Reason.Total),
			total: mt5Total(read, format),
		};
	return { rows, total: fileTotal(read, format) };
}

/** Reads a file with the columns that the trader matched. It stops while an answer is missing. */
export async function parseFileSource(
	scope: FileScope,
	file: { csv: string; headerRow: number; format: CsvFormat },
): Promise<{ rows: ImportPreviewRow[]; format: Omit<BatchFormat, "name"> }> {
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
	const { rows, total } = await parseFileTable(scope, table, format);
	return { rows, format: { ...format, total } };
}
