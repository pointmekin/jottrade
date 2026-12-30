import type { SavedSymbol } from "./contract";
import {
	type FileFacts,
	fileConflict,
	missingAnswers,
	readFileFacts,
	splitTotals,
	withProvenFacts,
} from "./csv-facts";
import {
	type CsvFormat,
	hasSameColumns,
	type SavedFormat,
	withLabels,
} from "./csv-format";
import { guessFormat } from "./csv-guess";
import { type FileRow, readFileRows } from "./csv-rows";
import {
	type CsvTable,
	findHeaderRow,
	guessHeaderRow,
	readCsvRecords,
	tableOf,
} from "./csv-table";

const FIRST_ROWS = 5;
const EXNESS_COLUMNS = /opening_time_utc|adjustment date/i;

/** An Exness file has fixed columns, so nobody has to match them. */
export const isExnessCsv = (csv: string) =>
	EXNESS_COLUMNS.test(csv.split(/\r?\n/, 1)[0]);

type OpenedFile = {
	fileName: string;
	csv: string;
	portfolioId: number;
	currency: string;
};
/** A file while the trader matches its columns. */
export type FileDraft = OpenedFile & {
	records: string[][];
	headerRow: number;
	format: CsvFormat;
	/** The saved matching that this file started with. */
	savedName: string | null;
	name: string;
};

/** Starts with the saved matching of a file with the same columns, else with a guess. */
export function openDraft(file: OpenedFile, saved: SavedFormat[]): FileDraft {
	const records = readCsvRecords(file.csv);
	for (const { name, format } of saved) {
		const headerRow = findHeaderRow(records, (labels) =>
			hasSameColumns(labels, format.labels),
		);
		if (headerRow === undefined) continue;
		const { labels } = tableOf(records, headerRow);
		return {
			...file,
			records,
			headerRow,
			format: withLabels(format, labels),
			savedName: name,
			name,
		};
	}
	const headerRow = guessHeaderRow(records);
	return {
		...file,
		records,
		headerRow,
		format: guessFormat(tableOf(records, headerRow)),
		savedName: null,
		name: "",
	};
}

/** Other names of columns need another matching. The answer about the clock stays. */
export function withHeaderRow(draft: FileDraft, headerRow: number): FileDraft {
	const format = guessFormat(tableOf(draft.records, headerRow));
	return {
		...draft,
		headerRow,
		savedName: null,
		format: { ...format, timeZone: format.timeZone ?? draft.format.timeZone },
	};
}

export type DraftView = {
	table: CsvTable;
	facts: FileFacts;
	/** The answers of the trader, with what the file proves. */
	format: CsvFormat;
	conflict: string | null;
	missing: string[];
	/** The first rows as JotTrade reads them. Empty while an answer is missing. */
	firstRows: FileRow[];
};

export function viewOf(
	{ records, headerRow, format: answers, currency }: FileDraft,
	savedSymbols: SavedSymbol[],
): DraftView {
	const table = tableOf(records, headerRow);
	const facts = readFileFacts(table, answers);
	const format = withProvenFacts(answers, facts);
	const conflict = fileConflict(facts);
	const missing = missingAnswers(format, facts);
	const { rows } = splitTotals(table, format);
	const firstRows =
		conflict || missing.length
			? []
			: readFileRows({ ...table, rows: rows.slice(0, FIRST_ROWS) }, format, {
					accountCurrency: currency,
					savedSymbols,
					source: "",
				});
	return { table, facts, format, conflict, missing, firstRows };
}

/** What to keep for the next file. A sign that this file did not show stays open. */
export const formatToSave = ({ format }: FileDraft, view: DraftView) => ({
	...view.format,
	decimalSign: view.facts.decimalSign.isNeeded
		? view.format.decimalSign
		: format.decimalSign,
});
