import Papa from "papaparse";
import { FileField } from "./csv-format";
import { readCsvRecords } from "./csv-table";
import {
	IBKR_FORMAT,
	IbkrColumn,
	type IbkrRow,
	ibkrRecord,
} from "./ibkr-format";

export type IbkrReport = {
	/** The fills as a CSV with the columns of `IBKR_FORMAT`. */
	csv: string;
	fillCount: number;
	symbolCount: number;
	currencies: string[];
	/** The first fill, to compare its time with the platform. */
	first: { symbol: string; at: string };
};
export type IbkrFile =
	| { fills: IbkrReport }
	| { csvToMatch: string; note: string };

const HOW_TO_EXPORT =
	"In Client Portal, open Performance & Reports, Flex Queries, and make an Activity Flex Query: in the section Trades, choose Executions and Select All. Run it as CSV.";

const REQUIRED = [
	"Symbol",
	"AssetClass",
	"Buy/Sell",
	"Quantity",
	"TradePrice",
	"IBCommission",
	"CurrencyPrimary",
	"FifoPnlRealized",
];
/** One of these columns is enough. */
const NUMBERS = ["TradeID", "IBExecID"];
const TIMES = ["DateTime", "Date/Time", "TradeTime"];
const SECTION_COLUMNS = ["ClientAccountID", "CurrencyPrimary", "AssetClass"];
const EXECUTION = "EXECUTION";
/** The lines at the start and the end of a file, an account and a section. */
const FRAME = /^(?:BO|EO)[FAS]$/;
const HEADER = "HEADER";

type Section = { labels: string[]; rows: string[][] };

function missingColumns({ labels }: Section) {
	const known = new Set(labels);
	return [
		...REQUIRED.filter((name) => !known.has(name)),
		...[NUMBERS, TIMES].flatMap((names) =>
			names.some((name) => known.has(name)) ? [] : [names[0]],
		),
	];
}

/** A Flex Query can have several sections in one file, each with its own names. */
function readSections(records: string[][]) {
	const sections: Section[] = [];
	for (const record of records) {
		const cells = record.map((cell) => cell.trim());
		if (!cells.some(Boolean) || FRAME.test(cells[0])) continue;
		const names = new Set(cells);
		if (cells[0] === HEADER || SECTION_COLUMNS.some((name) => names.has(name)))
			sections.push({ labels: cells, rows: [] });
		else sections.at(-1)?.rows.push(cells);
	}
	return sections;
}

const ZONE_OFFSET: Record<string, string> = { EST: "-05:00", EDT: "-04:00" };

/** "20260114;093000 EST" and "20260114093000" as a date and a time that JotTrade reads. */
export function plainTime(text: string) {
	return text
		.replace(/^(\d{8})(?=\d{6}(?!\d))/, "$1 ")
		.replace(/[;,]\s*/, " ")
		.replace(/ (\d{2})(\d{2})(\d{2})(?!\d)/, " $1:$2:$3")
		.replace(/ (EST|EDT)$/, (_, zone: string) => ZONE_OFFSET[zone]);
}

type Row = (name: string) => string;
type Execution = { row: IbkrRow; order: string; isCancel: boolean };

const timeOf = (cell: Row) =>
	plainTime(
		cell("DateTime") ||
			cell("Date/Time") ||
			`${cell("TradeDate")} ${cell("TradeTime")}`,
	);

function readExecution(cell: Row): Execution {
	const side = cell("Buy/Sell").toUpperCase();
	const isCancel =
		side.includes("(CA.)") || cell("TransactionType") === "TradeCancel";
	return {
		isCancel,
		order: cell("OrigTradeID"),
		row: {
			[FileField.Ticket]: cell("TradeID") || cell("IBExecID"),
			[FileField.Symbol]: cell("Symbol"),
			[FileField.Side]: side.replace("(CA.)", "").trim(),
			// A sale has a minus, and the side says it already.
			[FileField.Size]: cell("Quantity").replace(/^-/, ""),
			[FileField.EntryDate]: timeOf(cell),
			[FileField.EntryPrice]: cell("TradePrice"),
			[FileField.Commission]: cell("IBCommission"),
			[FileField.Fees]: cell("Taxes"),
			[FileField.Result]: cell("FifoPnlRealized"),
			[FileField.Currency]: cell("CurrencyPrimary"),
			[FileField.Account]: cell("ClientAccountID"),
			[IbkrColumn.Contract]: cell("Conid") || cell("Symbol"),
			[IbkrColumn.Asset]: cell("AssetClass"),
			[IbkrColumn.CommissionCurrency]: cell("IBCommissionCurrency"),
			[IbkrColumn.Effect]: cell("Open/CloseIndicator"),
			[IbkrColumn.Cancels]: "",
		},
	};
}

function executionsOf({ labels, rows }: Section) {
	const place = new Map(labels.map((label, index) => [label, index]));
	return rows.flatMap((cells) => {
		const cell: Row = (name) => cells[place.get(name) ?? -1] ?? "";
		// The rows of orders, symbols and closed lots repeat the executions.
		return place.has("LevelOfDetail") && cell("LevelOfDetail") !== EXECUTION
			? []
			: [readExecution(cell)];
	});
}

/** The number says which fill it is, so the same number twice is one fill in two sections. */
function withoutRepeats(executions: Execution[]) {
	const seen = new Set<string>();
	return executions.filter(({ row, isCancel }) => {
		if (!row[FileField.Ticket]) return true;
		const key = JSON.stringify([isCancel, ...ibkrRecord(row)]);
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}

const SAME_FILL = [
	FileField.Account,
	IbkrColumn.Contract,
	FileField.Side,
	FileField.Size,
	FileField.EntryPrice,
] as const;

/** A cancellation is a row of its own next to the fill, and neither one is a trade. */
function withoutCancelled(executions: Execution[]): IbkrRow[] {
	const fills = executions.filter(({ isCancel }) => !isCancel);
	const open: IbkrRow[] = [];
	for (const cancel of executions.filter(({ isCancel }) => isCancel)) {
		const { order, row } = cancel;
		const isNumbered = order !== "" && order !== "0";
		const place = fills.findIndex(({ row: fill }) =>
			isNumbered
				? fill[FileField.Ticket] === order &&
					fill[FileField.Account] === row[FileField.Account]
				: SAME_FILL.every((column) => fill[column] === row[column]),
		);
		if (place >= 0) fills.splice(place, 1);
		else
			open.push({
				...row,
				[IbkrColumn.Cancels]: isNumbered ? order : "unknown",
			});
	}
	return [...fills.map(({ row }) => row), ...open];
}

const toCsv = (records: string[][]) => Papa.unparse(records, { newline: "\n" });

const isStatement = (records: string[][]) =>
	records.some(
		([section, kind, name]) =>
			kind === "Header" &&
			((section === "Statement" && name === "Field Name") ||
				(section === "Trades" && name === "DataDiscriminator")),
	);

/** A Flex Query with trades, but without all the columns: what is missing, and the table. */
function readIncomplete(sections: Section[]): IbkrFile {
	const [section] = sections
		.filter(({ labels }) => labels.includes("Buy/Sell"))
		.sort((a, b) => missingColumns(a).length - missingColumns(b).length);
	if (!section?.rows.length)
		throw Error(
			`This file of Interactive Brokers has no trades. ${HOW_TO_EXPORT}`,
		);
	return {
		csvToMatch: toCsv([section.labels, ...section.rows]),
		note: `This looks like a Flex Query of Interactive Brokers, but it does not have ${missingColumns(section).join(", ")}. JotTrade needs these columns to make trades from single fills. ${HOW_TO_EXPORT}`,
	};
}

/** Null when Interactive Brokers did not make the file. */
export function readIbkrFile(csv: string): IbkrFile | null {
	if (!/DataDiscriminator|AssetClass|CurrencyPrimary|Field Name/.test(csv))
		return null;
	const records = readCsvRecords(csv);
	if (isStatement(records))
		throw Error(
			`This is a statement of Interactive Brokers. It has no number for each fill, so JotTrade cannot tell two equal fills from one. ${HOW_TO_EXPORT}`,
		);
	const sections = readSections(records);
	if (!sections.some(({ labels }) => labels.includes("CurrencyPrimary")))
		return null;
	const trades = sections.filter((section) => !missingColumns(section).length);
	if (!trades.length) return readIncomplete(sections);
	const rows = withoutCancelled(withoutRepeats(trades.flatMap(executionsOf)));
	const [first] = rows;
	if (!first)
		throw Error(
			trades.some((section) => section.rows.length)
				? `This Flex Query has no executions. ${HOW_TO_EXPORT}`
				: "This Flex Query has no trades in its period. Choose a longer period, then run it again.",
		);
	return {
		fills: {
			csv: toCsv([IBKR_FORMAT.labels, ...rows.map(ibkrRecord)]),
			fillCount: rows.length,
			symbolCount: new Set(rows.map((row) => row[IbkrColumn.Contract])).size,
			currencies: [...new Set(rows.map((row) => row[FileField.Currency]))],
			first: {
				symbol: first[FileField.Symbol],
				at: first[FileField.EntryDate],
			},
		},
	};
}
