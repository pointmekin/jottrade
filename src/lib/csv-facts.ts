import {
	type CsvFormat,
	DateOrder,
	DecimalSign,
	FIELD_LABEL,
	FileField,
	hasCosts,
	isMatched,
	REQUIRED_FIELDS,
	RowKind,
} from "./csv-format";
import type { CsvTable, TableRow } from "./csv-table";
import {
	hasUnclearOrder,
	isBlank,
	provenDecimal,
	provenOrder,
	readAmountText,
	readClock,
	readDateText,
} from "./csv-values";

export const DATE_FIELDS = [FileField.EntryDate, FileField.ExitDate] as const;
const NUMBER_FIELDS = [
	FileField.EntryPrice,
	FileField.Size,
	FileField.ExitPrice,
	FileField.Result,
	FileField.Commission,
	FileField.Fees,
	FileField.Swap,
	FileField.Stop,
	FileField.Target,
] as const;

export const cellOf = (
	{ source }: TableRow,
	format: Pick<CsvFormat, "columns">,
	field: FileField,
) => {
	const text = source[format.columns[field] ?? ""] ?? "";
	return isBlank(text) ? "" : text.trim();
};

type Proof = { rowNumber: number; text: string };
/** What the whole file says about a choice that one row cannot make. */
export type Evidence<Choice> = {
	/** The file has a value that needs the choice. */
	isNeeded: boolean;
	proofs: { choice: Choice; proof: Proof }[];
	/** A value that reads in two ways, for the question. */
	example: string | null;
};

/** The rows at the end without a side, a time and a price: a total or a note, not a trade. */
export function splitTotals(table: CsvTable, format: CsvFormat) {
	const isTrade = (row: TableRow) =>
		Boolean(
			cellOf(row, format, FileField.Side) ||
				cellOf(row, format, FileField.EntryPrice) ||
				// "Total" can be in the column of the date.
				readDateText(cellOf(row, format, FileField.EntryDate)),
		);
	let end = table.rows.length;
	while (end && !isTrade(table.rows[end - 1])) end -= 1;
	return end
		? { rows: table.rows.slice(0, end), totals: table.rows.slice(end) }
		: { rows: table.rows, totals: [] };
}

function collect<Choice>(
	rows: TableRow[],
	format: CsvFormat,
	fields: readonly FileField[],
	read: (text: string) => { choice: Choice | null; isUnclear: boolean },
): Evidence<Choice> {
	const values = rows.flatMap((row) =>
		fields.flatMap((field) => {
			const text = cellOf(row, format, field);
			return text
				? [{ proof: { rowNumber: row.rowNumber, text }, ...read(text) }]
				: [];
		}),
	);
	const first = new Map<Choice, Proof>();
	for (const { choice, proof } of values)
		if (choice !== null && !first.has(choice)) first.set(choice, proof);
	const unclear = values.find(({ isUnclear }) => isUnclear);
	return {
		isNeeded: first.size > 0 || unclear !== undefined,
		proofs: [...first].map(([choice, proof]) => ({ choice, proof })),
		example: unclear?.proof.text ?? null,
	};
}

export type FileFacts = {
	dateOrder: Evidence<DateOrder>;
	decimalSign: Evidence<DecimalSign>;
	/** False when each time in the file has its own time zone. */
	needsTimeZone: boolean;
	hasTimeOfDay: boolean;
	accounts: string[];
	sideWords: string[];
};

export function readFileFacts(table: CsvTable, format: CsvFormat): FileFacts {
	const { rows } = splitTotals(table, format);
	const distinct = (field: FileField) => [
		...new Set(rows.map((row) => cellOf(row, format, field)).filter(Boolean)),
	];
	const clocks = rows.flatMap((row) =>
		[
			[FileField.EntryDate, FileField.EntryTime],
			[FileField.ExitDate, FileField.ExitTime],
		].flatMap(([dateField, timeField]) => {
			const date = cellOf(row, format, dateField);
			if (!date) return [];
			const time = cellOf(row, format, timeField);
			return [readClock(time || (readDateText(date)?.rest ?? ""))];
		}),
	);
	return {
		dateOrder: collect(rows, format, DATE_FIELDS, (text) => {
			const choice = provenOrder(text);
			return { choice, isUnclear: !choice && hasUnclearOrder(text) };
		}),
		decimalSign: collect(rows, format, NUMBER_FIELDS, (text) => {
			const proven = provenDecimal(readAmountText(text)?.digits ?? "");
			const isUnclear = proven === "either";
			return { choice: isUnclear ? null : proven, isUnclear };
		}),
		needsTimeZone: clocks.some((clock) => clock?.offsetMinutes == null),
		hasTimeOfDay: clocks.some(Boolean),
		accounts: distinct(FileField.Account),
		sideWords: distinct(FileField.Side),
	};
}

const ORDER_NAME: Record<DateOrder, string> = {
	[DateOrder.DayFirst]: "the day first",
	[DateOrder.MonthFirst]: "the month first",
};
const DECIMAL_NAME: Record<DecimalSign, string> = {
	[DecimalSign.Point]: "a decimal point",
	[DecimalSign.Comma]: "a decimal comma",
};

function conflictText<Choice extends string>(
	{ proofs }: Evidence<Choice>,
	names: Record<Choice, string>,
	what: string,
) {
	if (proofs.length < 2) return null;
	const [first, second] = proofs.map(
		({ choice, proof }) =>
			`row ${proof.rowNumber} has ${names[choice]} (${proof.text})`,
	);
	return `This file mixes ${what}: ${first}, and ${second}. JotTrade cannot know which one is right. Export the file again with one way for all rows.`;
}

/** Why the file cannot be read, whatever the trader answers. */
export const fileConflict = (facts: FileFacts) =>
	conflictText(facts.dateOrder, ORDER_NAME, "two orders of the date") ??
	conflictText(facts.decimalSign, DECIMAL_NAME, "two decimal signs");

/** The proof in the file wins over an answer or a saved matching. */
export function withProvenFacts(format: CsvFormat, facts: FileFacts) {
	const decimalSign = facts.decimalSign.isNeeded
		? format.decimalSign
		: DecimalSign.Point;
	return {
		...format,
		account: isMatched(format, FileField.Account) ? format.account : null,
		dateOrder: facts.dateOrder.proofs.at(0)?.choice ?? format.dateOrder,
		decimalSign: facts.decimalSign.proofs.at(0)?.choice ?? decimalSign,
	};
}

const FILL_WORDS = /\b(?:fill|fills|execution|executions|exec)\b/i;

/** One price and one time in each row can be a fill, a part of a trade. */
export const looksLikeFills = (format: CsvFormat) =>
	(!isMatched(format, FileField.ExitDate) &&
		!isMatched(format, FileField.ExitPrice)) ||
	format.labels.some((label) => FILL_WORDS.test(label));

/** A file with several accounts, or with another one than the saved matching. */
export const mustChooseAccount = (format: CsvFormat, { accounts }: FileFacts) =>
	(accounts.length > 1 || (accounts.length === 1 && format.account !== null)) &&
	!accounts.includes(format.account ?? "");

/** Matched columns that do not go together: a date of the close without a price. */
function missingFields(format: CsvFormat) {
	const exits = [FileField.ExitDate, FileField.ExitPrice];
	const needsExit = exits.some((field) => isMatched(format, field));
	return [...REQUIRED_FIELDS, ...(needsExit ? exits : [])].filter(
		(field) => !isMatched(format, field),
	);
}

const needsBasis = (format: CsvFormat) =>
	isMatched(format, FileField.Result) &&
	hasCosts(format) &&
	!format.resultBasis;

/** What the trader must still match or answer. Empty when JotTrade can read the file. */
export function missingAnswers(format: CsvFormat, facts: FileFacts): string[] {
	const answers: [string, boolean][] = [
		["Time zone", facts.needsTimeZone && !format.timeZone],
		["Order of the date", facts.dateOrder.isNeeded && !format.dateOrder],
		["Decimal sign", !format.decimalSign],
		["Result before or after fees", needsBasis(format)],
		["Account in the file", mustChooseAccount(format, facts)],
		[
			"What one row is",
			!format.platform &&
				looksLikeFills(format) &&
				format.rowKind !== RowKind.Trades,
		],
	];
	return [
		...missingFields(format).map((field) => FIELD_LABEL[field]),
		...answers.flatMap(([name, isMissing]) => (isMissing ? [name] : [])),
	];
}
