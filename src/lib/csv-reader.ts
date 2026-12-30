import Decimal from "decimal.js";
import { cellOf } from "./csv-facts";
import {
	type CsvFormat,
	DecimalSign,
	FIELD_LABEL,
	FileField,
} from "./csv-format";
import type { TableRow } from "./csv-table";
import {
	type FileTime,
	readAmount,
	readAmountText,
	readFileTime,
} from "./csv-values";
import type { ImportRowIssue } from "./import-values";
import { CloseError } from "./trade-close";

const MONEY_FIELDS: FileField[] = [
	FileField.Result,
	FileField.Commission,
	FileField.Fees,
	FileField.Swap,
];

/** One row while JotTrade reads it: its cells, and what is wrong with them. */
export type Reader = ReturnType<typeof rowReader>;

export function rowReader(row: TableRow, format: CsvFormat) {
	const issues: ImportRowIssue[] = [];
	const hints: string[] = [];
	const cell = (field: FileField) => cellOf(row, format, field);
	const issue = (field: FileField, message: string) => {
		issues.push({
			column: format.columns[field] ?? FIELD_LABEL[field],
			message,
		});
	};
	const amount = (field: FileField) => {
		const text = cell(field);
		if (!text) return null;
		const value = readAmount(text, format.decimalSign ?? DecimalSign.Point);
		if (value === null) {
			// "Hide amounts" cannot change a saved message, so a message has no amount.
			const what = MONEY_FIELDS.includes(field) ? "This" : `"${text}"`;
			issue(field, `${what} is not a number.`);
		}
		return value;
	};
	return { row, format, issues, hints, cell, issue, amount };
}

/** A price or a size. Some files write 0 for "none", so the caller says if that is a value. */
export function positive(reader: Reader, field: FileField) {
	if (!reader.cell(field)) {
		reader.issue(field, "A value is required.");
		return "0";
	}
	const value = reader.amount(field);
	if (value === null) return "0";
	if (new Decimal(value).lte(0))
		reader.issue(field, "Enter a number above 0, for example 0.10.");
	return value;
}

export const optionalPrice = (reader: Reader, field: FileField) => {
	const value = reader.amount(field);
	return value !== null && new Decimal(value).gt(0) ? value : null;
};

export function money(
	reader: Reader,
	field: FileField,
	accountCurrency: string,
) {
	const value = reader.amount(field);
	const code = readAmountText(reader.cell(field))?.code;
	if (code && code !== accountCurrency)
		reader.issue(
			field,
			`This amount is in ${code}, and the account is in ${accountCurrency}.`,
		);
	return value;
}

function readTime(
	reader: Reader,
	dateField: FileField,
	timeField: FileField,
): FileTime | null {
	const { format } = reader;
	const date = reader.cell(dateField);
	if (!date) {
		reader.issue(dateField, "A date is required. JotTrade never fills it in.");
		return null;
	}
	const text = `${date} ${reader.cell(timeField)}`.trim();
	const time = readFileTime(
		date,
		reader.cell(timeField),
		format.dateOrder,
		format.timeZone,
	);
	if (!time) reader.issue(dateField, `"${text}" is not a date and a time.`);
	if (time?.isSkipped)
		reader.issue(
			dateField,
			`${text} does not exist in ${format.timeZone}: the clocks went forward. Check the time zone of the file.`,
		);
	return time;
}

const TWICE = (text: string, format: CsvFormat, which: string) =>
	`${text} came twice in ${format.timeZone}, because the clocks went back. JotTrade uses the ${which} one.`;

export function readTimes(reader: Reader, isClosed: boolean) {
	const { format, hints, cell } = reader;
	const textOf = (date: FileField, time: FileField) =>
		`${cell(date)} ${cell(time)}`.trim();
	const entry = readTime(reader, FileField.EntryDate, FileField.EntryTime);
	const entryDate = entry?.instants[0] ?? "";
	if (entry && entry.instants.length > 1)
		hints.push(
			TWICE(textOf(FileField.EntryDate, FileField.EntryTime), format, "first"),
		);
	if (!isClosed) return { entryDate, exitDate: null };
	const exit = readTime(reader, FileField.ExitDate, FileField.ExitTime);
	const exitDate =
		exit?.instants.find((at) => at >= entryDate) ?? exit?.instants[0] ?? "";
	if (exit && exit.instants.length > 1)
		hints.push(
			TWICE(
				textOf(FileField.ExitDate, FileField.ExitTime),
				format,
				exitDate === exit.instants[0] ? "first" : "second",
			),
		);
	if (entryDate && exitDate && exitDate < entryDate)
		reader.issue(FileField.ExitDate, CloseError.ExitBeforeEntry);
	return { entryDate, exitDate };
}
