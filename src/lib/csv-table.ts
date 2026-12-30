import Papa from "papaparse";
import { MAX_COLUMNS, MAX_LABEL } from "./csv-format";
import {
	IMPORT_TOO_LARGE,
	MAX_IMPORT_BYTES,
	MAX_IMPORT_ROWS,
} from "./import-source";
import type { CsvRow } from "./import-values";

const DELIMITERS = [",", ";", "\t", "|"];
const SAMPLE_RECORDS = 60;
/** How far down the names of the columns can be. */
const HEADER_SEARCH = 30;
const HAS_DIGIT_START = /^[-+($€£]?\d/;

export type TableRow = {
	/** The place in the file, with the title rows and the empty rows. The first one is 1. */
	rowNumber: number;
	source: CsvRow;
};
export type CsvTable = { labels: string[]; rows: TableRow[] };

const filled = (record: string[]) => record.filter((cell) => cell.trim());

function parseWith(csv: string, delimiter: string, preview = 0) {
	return Papa.parse<string[]>(csv, { delimiter, preview });
}

/** The delimiter that gives the most records the same number of cells. */
function findDelimiter(csv: string) {
	const scored = DELIMITERS.map((delimiter) => {
		const counts = new Map<number, number>();
		for (const record of parseWith(csv, delimiter, SAMPLE_RECORDS).data)
			if (record.length > 1)
				counts.set(record.length, (counts.get(record.length) ?? 0) + 1);
		const [width, records] = [...counts].sort(
			(a, b) => b[1] - a[1] || b[0] - a[0],
		)[0] ?? [0, 0];
		return { delimiter, width, records };
	});
	return scored.reduce((best, item) =>
		item.records > best.records ||
		(item.records === best.records && item.width > best.width)
			? item
			: best,
	);
}

/** Every record of the file, with the title rows, so that a row number is the place in the file. */
export function readCsvRecords(csv: string): string[][] {
	if (new TextEncoder().encode(csv).byteLength > MAX_IMPORT_BYTES)
		throw Error(IMPORT_TOO_LARGE);
	const text = csv.replace(/^\uFEFF/, "");
	const { delimiter, records } = findDelimiter(text);
	if (!records)
		throw Error(
			"This file has only one column. Export the trades as a CSV with a column for each fact.",
		);
	const { data, errors } = parseWith(text, delimiter);
	const [problem] = errors;
	if (problem)
		throw Error(
			`Row ${(problem.row ?? 0) + 1} could not be read (${problem.message}).`,
		);
	return data;
}

/** The first of the widest rows without a number at the start of a cell. The first one is 1. */
export function guessHeaderRow(records: string[][]): number {
	const widths = records.slice(0, HEADER_SEARCH).map((record) => {
		const cells = filled(record);
		return cells.some((cell) => HAS_DIGIT_START.test(cell.trim()))
			? 0
			: cells.length;
	});
	return widths.indexOf(Math.max(...widths)) + 1;
}

/** Each column gets a name of its own: "Price" and "Price (2)", or "Column 5" without a name. */
export function labelsOf(records: string[][], headerRow: number): string[] {
	const used = new Set<string>();
	const freeName = (name: string) => {
		const isUsed = (label: string) => used.has(label.toLowerCase());
		if (!isUsed(name)) return name;
		let count = 2;
		while (isUsed(`${name} (${count})`)) count += 1;
		return `${name} (${count})`;
	};
	const cells = [...(records[headerRow - 1] ?? [])];
	while (cells.length && !cells.at(-1)?.trim()) cells.pop();
	return cells.map((cell, index) => {
		const name =
			cell
				.trim()
				.replaceAll(/\s+/g, " ")
				.slice(0, MAX_LABEL - 8) || `Column ${index + 1}`;
		const label = freeName(name);
		used.add(label.toLowerCase());
		return label;
	});
}

export function tableOf(records: string[][], headerRow: number): CsvTable {
	const labels = labelsOf(records, headerRow);
	if (labels.length < 2)
		throw Error(
			`Row ${headerRow} has no names of columns. Choose another row.`,
		);
	if (labels.length > MAX_COLUMNS)
		throw Error(`This file has more than ${MAX_COLUMNS} columns.`);
	const rows = records.flatMap((record, index): TableRow[] => {
		const rowNumber = index + 1;
		if (rowNumber <= headerRow || !filled(record).length) return [];
		if (filled(record.slice(labels.length)).length)
			throw Error(
				`Row ${rowNumber} has more values than the ${labels.length} columns of row ${headerRow}. If a number in it has a comma, the file must put quotes around it.`,
			);
		const source = Object.fromEntries(
			labels.map((label, column) => [label, record[column]?.trim() ?? ""]),
		);
		return [{ rowNumber, source }];
	});
	if (!rows.length) throw Error("This file has no rows below the columns.");
	if (rows.length > MAX_IMPORT_ROWS)
		throw Error(
			`This file has ${rows.length} rows. The limit is ${MAX_IMPORT_ROWS}. Export a shorter period, then import each file.`,
		);
	return { labels, rows };
}

/** The row of a saved matching, also when this file has another number of title rows. */
export function findHeaderRow(
	records: string[][],
	isKnown: (labels: string[]) => boolean,
): number | undefined {
	const last = Math.min(records.length, HEADER_SEARCH);
	for (let row = 1; row <= last; row += 1)
		if (isKnown(labelsOf(records, row))) return row;
	return undefined;
}
