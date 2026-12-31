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
	FilePlatform,
	FORMAT_NAME_MAX,
	hasSameColumns,
	PLATFORM_NAME,
	type SavedFormat,
	withLabels,
} from "./csv-format";
import { guessFormat } from "./csv-guess";
import { leftOutText } from "./csv-review";
import { type FileRow, readFileRows } from "./csv-rows";
import {
	type CsvTable,
	findHeaderRow,
	guessHeaderRow,
	readCsvRecords,
	tableOf,
} from "./csv-table";
import type { IbkrReport } from "./ibkr-file";
import { IBKR_FORMAT } from "./ibkr-format";
import { readFillRows } from "./ibkr-rows";
import { MT5_FORMAT } from "./mt5-format";
import type { Mt5Report } from "./mt5-report";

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
	/** What the trader must know about the file before the columns. */
	note?: string;
	/** A report of a platform has known columns, so the trader answers only the time zone. */
	report?: Mt5Report;
	/** A file with the single fills of Interactive Brokers. */
	fills?: IbkrReport;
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

/** Starts with the time zone that the trader gave for this server before. */
export function openReport(
	file: Omit<OpenedFile, "csv">,
	report: Mt5Report,
	saved: SavedFormat[],
): FileDraft {
	const name = [PLATFORM_NAME[FilePlatform.MetaTrader5], report.server]
		.filter(Boolean)
		.join(", ")
		.slice(0, FORMAT_NAME_MAX)
		.trim();
	const known = saved.find(
		(item) =>
			item.name === name && item.format.platform === FilePlatform.MetaTrader5,
	);
	return {
		...file,
		csv: report.csv,
		records: readCsvRecords(report.csv),
		headerRow: 1,
		format: { ...MT5_FORMAT, timeZone: known?.format.timeZone ?? null },
		savedName: known?.name ?? null,
		name,
		report,
	};
}

/** Starts with the time zone and the account of the last file, else with the time of New York. */
export function openFills(
	file: Omit<OpenedFile, "csv">,
	fills: IbkrReport,
	saved: SavedFormat[],
): FileDraft {
	const name = PLATFORM_NAME[FilePlatform.InteractiveBrokers];
	const known = saved.find(
		({ format }) => format.platform === FilePlatform.InteractiveBrokers,
	);
	const { timeZone, account } = known?.format ?? IBKR_FORMAT;
	return {
		...file,
		csv: fills.csv,
		records: readCsvRecords(fills.csv),
		headerRow: 1,
		format: { ...IBKR_FORMAT, timeZone, account },
		savedName: known?.name ?? null,
		name: known?.name ?? name,
		fills,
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
	/** What a file of fills has that is not a trade. */
	leftOut: string | null;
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
	const context = { accountCurrency: currency, savedSymbols, source: "" };
	const answered = { table, facts, format, conflict, missing };
	if (format.platform === FilePlatform.InteractiveBrokers) {
		const isReadable = !conflict && !missing.length;
		const rows = isReadable ? readFillRows(table, format, context).rows : [];
		return {
			...answered,
			// The journal can have the start of a position, so a question waits for the preview.
			firstRows: rows
				.filter(({ record, question }) => record && !question)
				.slice(0, FIRST_ROWS),
			leftOut: leftOutText(rows),
		};
	}
	const { rows } = splitTotals(table, format);
	const firstRows =
		conflict || missing.length
			? []
			: readFileRows(
					{ ...table, rows: rows.slice(0, FIRST_ROWS) },
					format,
					context,
				);
	return { ...answered, firstRows, leftOut: null };
}

/** What to keep for the next file. A sign that this file did not show stays open. */
export const formatToSave = ({ format }: FileDraft, view: DraftView) => ({
	...view.format,
	decimalSign: view.facts.decimalSign.isNeeded
		? view.format.decimalSign
		: format.decimalSign,
});
