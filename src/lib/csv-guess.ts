import {
	CostSign,
	type CsvFormat,
	FileField,
	ResultBasis,
	SizeUnit,
} from "./csv-format";
import type { CsvTable } from "./csv-table";
import { isBlank, readAmountText, readClock, readDateText } from "./csv-values";

const SAMPLES = 20;

/** The usual names of a column, the clearest name first. */
const NAMES: Record<FileField, string> = {
	symbol:
		"symbol|instrument|ticker|market|contract|pair|asset|product|security|underlying|item",
	side: "side|direction|buy sell|b s|long short|market position|type|action|trade type|position type|order type",
	entryDate:
		"open time|opening time|entry time|open date|opening date|entry date|opened|opened at|date opened|entry datetime|open datetime|trade date|date time|datetime|date|time",
	entryTime: "open time|opening time|entry time|time opened|time",
	entryPrice:
		"entry price|open price|opening price|avg entry price|average entry price|price open|entry|price|avg price|average price|fill price",
	size: "size|quantity|qty|volume|lots|lot|amount|units|contracts|shares|position size|filled qty",
	exitDate:
		"close time|closing time|exit time|close date|closing date|exit date|closed|closed at|date closed|exit datetime|close datetime",
	exitTime: "close time|closing time|exit time|time closed",
	exitPrice:
		"exit price|close price|closing price|avg exit price|average exit price|price close|exit",
	result:
		"net profit|net p l|net pnl|net result|profit|p l|pnl|realized p l|realized pnl|profit loss|gain loss|result|gross profit|gross p l|gross pnl",
	commission: "commission|commissions|comm",
	fees: "fees|fee|total fees|charges|taxes|exchange fee",
	swap: "swap|swaps|funding|funding fee|overnight fee|rollover",
	stop: "stop loss|s l|sl|stop|stop price",
	target: "take profit|t p|tp|target|target price",
	ticket:
		"ticket|trade id|trade number|trade no|position id|position|order id|deal id|deal|order",
	status: "status|state|order status",
	account: "account|account number|account id|account name",
	currency: "currency|account currency|ccy",
};

const Kind = {
	Date: "date",
	Time: "time",
	Number: "number",
	Text: "text",
} as const;
type Kind = (typeof Kind)[keyof typeof Kind];
const DATES = new Set<FileField>([FileField.EntryDate, FileField.ExitDate]);
const TIMES = new Set<FileField>([FileField.EntryTime, FileField.ExitTime]);
const TEXTS = new Set<FileField>([
	FileField.Symbol,
	FileField.Side,
	FileField.Ticket,
	FileField.Status,
	FileField.Account,
	FileField.Currency,
]);

/** The name without its unit and its number: "Price (2)" and "Price (USD)" are "price". */
const plainName = (label: string) =>
	label
		.toLowerCase()
		.replaceAll(/\([^()]*\)/g, " ")
		.replaceAll(/[^a-z0-9]+/g, " ")
		.trim();

function kindOf(values: string[]): Kind | null {
	if (!values.length) return null;
	const isMost = (test: (value: string) => boolean) =>
		values.filter(test).length * 2 >= values.length;
	if (isMost((value) => readDateText(value) !== null)) return Kind.Date;
	if (isMost((value) => readClock(value) !== null)) return Kind.Time;
	if (isMost((value) => readAmountText(value) !== null)) return Kind.Number;
	return Kind.Text;
}

/** An empty column has no kind, so only its name counts. */
function fits(field: FileField, kind: Kind | null) {
	if (kind === null || TEXTS.has(field)) return true;
	if (DATES.has(field)) return kind === Kind.Date;
	if (TIMES.has(field)) return kind === Kind.Time;
	return kind === Kind.Number;
}

const valuesOf = (table: CsvTable, label: string) =>
	table.rows
		.map((row) => row.source[label] ?? "")
		.filter((value) => !isBlank(value))
		.slice(0, SAMPLES);

/** Two different values of a column, for the trader. */
export const samplesOf = (table: CsvTable, label: string) =>
	[...new Set(valuesOf(table, label))].slice(0, 2);

export function guessColumns(table: CsvTable): CsvFormat["columns"] {
	const free = new Map(
		table.labels.map((label) => [
			label,
			{ name: plainName(label), kind: kindOf(valuesOf(table, label)) },
		]),
	);
	const columns: CsvFormat["columns"] = {};
	const take = (field: FileField, names: string[]) => {
		for (const name of names)
			for (const [label, column] of free)
				if (column.name === name && fits(field, column.kind)) {
					columns[field] = label;
					free.delete(label);
					return;
				}
	};
	for (const field of Object.values(FileField))
		take(field, NAMES[field].split("|"));
	// A second column with the name of the entry is the exit: "Time", "Price", "Time", "Price".
	const seconds = [
		[FileField.EntryDate, FileField.ExitDate],
		[FileField.EntryTime, FileField.ExitTime],
		[FileField.EntryPrice, FileField.ExitPrice],
	] as const;
	for (const [entry, exit] of seconds) {
		const label = columns[entry];
		if (label && !columns[exit]) take(exit, [plainName(label)]);
	}
	return withoutSpareTimes(table, columns);
}

/** A date that has its own time needs no second column. */
function withoutSpareTimes(table: CsvTable, columns: CsvFormat["columns"]) {
	const result = { ...columns };
	for (const [date, time] of [
		[FileField.EntryDate, FileField.EntryTime],
		[FileField.ExitDate, FileField.ExitTime],
	] as const)
		if (!needsTimeColumn(table, columns[date])) delete result[time];
	return result;
}

/** True when the dates of a column have no time. */
export const needsTimeColumn = (table: CsvTable, label: string | undefined) =>
	label !== undefined &&
	!valuesOf(table, label).some((value) =>
		readClock(readDateText(value)?.rest ?? ""),
	);

/** A minus in the column shows that a cost has a sign. */
const guessCostSign = (table: CsvTable, labels: (string | undefined)[]) =>
	labels
		.flatMap((label) => (label ? valuesOf(table, label) : []))
		.some((value) => readAmountText(value)?.isNegative)
		? CostSign.Signed
		: CostSign.Cost;

function guessBasis(label: string | undefined) {
	const name = plainName(label ?? "");
	if (/\bnet\b/.test(name)) return ResultBasis.AfterFees;
	return /\bgross\b/.test(name) ? ResultBasis.BeforeFees : null;
}

/** A start for the trader, who confirms each part. What the file does not say stays open. */
export function guessFormat(table: CsvTable): CsvFormat {
	const columns = guessColumns(table);
	const isUtc = /\b(?:utc|gmt)\b(?! ?[+-]\d)/i.test(columns.entryDate ?? "");
	const feeSign = guessCostSign(table, [columns.commission, columns.fees]);
	return {
		labels: table.labels,
		columns,
		timeZone: isUtc ? "UTC" : null,
		dateOrder: null,
		decimalSign: null,
		sizeUnit: SizeUnit.Native,
		feeSign,
		// A platform that signs its commission signs its swap too.
		swapSign:
			feeSign === CostSign.Signed
				? feeSign
				: guessCostSign(table, [columns.swap]),
		resultBasis: guessBasis(columns.result),
		rowKind: null,
		sideWords: {},
		account: null,
	};
}
