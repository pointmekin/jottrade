import Decimal from "decimal.js";

/** A cell of the report as text. An empty cell keeps its place. */
export type ReportRow = string[];
export type ReportTable = {
	/** The names of the columns, without the empty ones. */
	labels: string[];
	/** The cells below each name. */
	rows: ReportRow[];
};

const TIME = /^\d{4}\.\d{2}\.\d{2} \d{2}:\d{2}/;
const STOP = "S / L";
const TARGET = "T / P";

const isTime = (cell: string | undefined) => TIME.test(cell ?? "");
const filled = (row: ReportRow) => row.filter(Boolean);
/**
 * One text for one number: an HTML file has "1.07810" and "-1 234.50", and the Excel file of the
 * same report has 1.0781 and -1234.5. The identity of a trade contains these texts.
 */
export function plainNumber(cell: string) {
	const digits = cell.replaceAll(" ", "");
	const isNumber = /^-?(?:\d{1,3}(?: \d{3})+|\d+)(?:\.\d+)?$/.test(cell);
	if (!isNumber) return cell;
	const value = new Decimal(digits);
	return value.isZero() ? "0" : value.toFixed();
}

/**
 * Each table of the report: a row with the names of the columns, and the rows below it.
 * A title, a total or an empty row ends the table.
 */
export function readTables(rows: ReportRow[]): ReportTable[] {
	const tables: ReportTable[] = [];
	let columns: number[] | null = null;
	for (const row of rows) {
		const places = row.flatMap((cell, index) => (cell ? [index] : []));
		const isData = row.slice(0, 3).some(isTime);
		if (isData && columns)
			tables
				.at(-1)
				?.rows.push(columns.map((place) => plainNumber(row[place] ?? "")));
		else if (!isData && places.length >= 10) {
			columns = places;
			tables.push({ labels: filled(row), rows: [] });
		} else columns = null;
	}
	return tables;
}

const ENGLISH = {
	positions:
		"Time|Position|Symbol|Type|Volume|Price|S / L|T / P|Time|Price|Commission|Swap|Profit",
	open: "Time|Position|Symbol|Type|Volume|Price|S / L|T / P|Market Price|Swap|Profit|Comment",
};
const SIDE = /^(?:buy|sell)$/;

/**
 * The names are in the language of the terminal, so the shape finds a table, and the values
 * confirm it. With an English "Time", the names must also be the known ones.
 */
function isKnown({ labels, rows }: ReportTable, english: string) {
	const isEnglish = labels[0] === "Time" || labels.includes("Symbol");
	return (
		(!isEnglish || labels.join("|") === english) &&
		rows.every((row) => isTime(row[0]) && SIDE.test(row[3]))
	);
}

const hasLevels = ({ labels }: ReportTable) =>
	labels[6] === STOP && labels[7] === TARGET;

export const isPositionsTable = (table: ReportTable) =>
	table.labels.length === 13 &&
	hasLevels(table) &&
	table.labels[0] === table.labels[8] &&
	table.labels[5] === table.labels[9] &&
	isKnown(table, ENGLISH.positions) &&
	table.rows.every((row) => isTime(row[8]));

export const isOpenTable = (table: ReportTable) =>
	table.labels.length === 12 &&
	hasLevels(table) &&
	table.rows.length > 0 &&
	isKnown(table, ENGLISH.open);

/** Its last six columns are the commission, the fee, the swap, the profit, the balance and the comment. */
export const isDealsTable = ({ labels }: ReportTable, time: string) =>
	// The column of the cost is hidden for most brokers.
	(labels.length === 14 || labels.length === 15) && labels[0] === time;

/** The report of the Trade tab has the open positions only, with the symbol first. */
export const isAccountReport = (tables: ReportTable[]) =>
	tables.some(
		({ labels, rows }) =>
			labels.length === 12 &&
			labels[6] === STOP &&
			rows.length > 0 &&
			rows.every((row) => isTime(row[2])),
	);

const ORDERS_COLUMNS = 11;

/** A table with positions whose columns JotTrade does not know, for example from a new version. */
export const isUnknownTable = (table: ReportTable) =>
	table.rows.length > 0 &&
	table.labels.includes(STOP) &&
	table.labels.includes(TARGET) &&
	table.labels.length !== ORDERS_COLUMNS &&
	!isPositionsTable(table) &&
	!isOpenTable(table);
