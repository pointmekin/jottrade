import Papa from "papaparse";
import { FileField, FilePlatform, PLATFORM_NAME } from "./csv-format";
import { sumImportMoney } from "./import-values";
import { MT5_FORMAT, Mt5Part, type Mt5Row, mt5Record } from "./mt5-format";
import {
	isAccountReport,
	isDealsTable,
	isOpenTable,
	isPositionsTable,
	isUnknownTable,
	plainNumber,
	type ReportRow,
	type ReportTable,
	readTables,
} from "./mt5-tables";

const HOW_TO_EXPORT =
	"In MetaTrader 5, open the History tab, right-click it, and choose Report.";
const ACCOUNT_LINE = /\(([A-Z]{3,5}), ?(.+), ?\w+, ?\w+\)$/;
/** The account line is one of the first rows. */
const HEAD_ROWS = 10;

export type Mt5Report = {
	/** The positions as a CSV with the columns of `MT5_FORMAT`. */
	csv: string;
	server: string | null;
	currency: string | null;
	closedCount: number;
	openCount: number;
	/** Deals that are not trades, for example deposits. */
	otherDeals: number;
	/** The open positions have columns that JotTrade does not know, so they are not in `csv`. */
	hasUnknownTable: boolean;
	/** The first position, to compare its time with the clock of the trader. */
	first: { symbol: string; openedAt: string };
};
/** What a report file is: a report that JotTrade knows, or a table whose columns the trader matches. */
export type ReportFile =
	| { report: Mt5Report }
	| { csvToMatch: string; note: string };

const isNumber = (text: string) => /^[+-]?\d+(?:\.\d+)?$/.test(text);
const sumOf = (cells: (string | undefined)[]) =>
	sumImportMoney(cells.map((cell) => (cell && isNumber(cell) ? cell : "0")));

type Deal = {
	isTrade: boolean;
	isEntry: boolean;
	order: string;
	costs: string;
	swap: string;
	profit: string;
};

function readDeal(row: ReportRow): Deal {
	const [profit, swap, fee, commission] = [-3, -4, -5, -6].map((at) =>
		row.at(at),
	);
	return {
		isTrade: row[3] === "buy" || row[3] === "sell",
		isEntry: row[4] === "in",
		order: row[7],
		costs: sumOf([commission, fee]),
		swap: sumOf([swap]),
		profit: sumOf([profit]),
	};
}

/** The first eight columns are the same for a closed and an open position. */
const openingOf = (row: ReportRow): Mt5Row => ({
	[FileField.EntryDate]: row[0],
	[FileField.Ticket]: row[1],
	[FileField.Symbol]: row[2],
	[FileField.Side]: row[3],
	[FileField.Size]: row[4],
	[FileField.EntryPrice]: row[5],
	[FileField.Stop]: row[6],
	[FileField.Target]: row[7],
});

function closedRow(row: ReportRow): Mt5Row {
	const costs = {
		[FileField.Commission]: row[10],
		[FileField.Swap]: row[11],
	};
	// "0.01 / 0.04": 0.01 of a position of 0.04 is closed, and the rest is open.
	const [closed, whole] = row[4].split(" / ").map(plainNumber);
	if (whole && whole !== closed)
		return {
			...openingOf(row),
			...costs,
			[FileField.Size]: whole,
			[FileField.Status]: "open",
			[Mt5Part.Size]: closed,
			[Mt5Part.Date]: row[8],
			[Mt5Part.Price]: row[9],
			[Mt5Part.Profit]: row[12],
		};
	return {
		...openingOf(row),
		...costs,
		[FileField.Size]: closed,
		[FileField.ExitDate]: row[8],
		[FileField.ExitPrice]: row[9],
		[FileField.Result]: row[12],
		[FileField.Status]: "closed",
	};
}

/**
 * The number of a position is the number of the order that opened it, so its entry costs come
 * from the deals. The swap and the profit change until the close, so they are left out.
 */
const openRow = (row: ReportRow, deals: Deal[]): Mt5Row => ({
	...openingOf(row),
	[FileField.Status]: "open",
	[FileField.Commission]: sumOf(
		deals
			.filter((deal) => deal.isEntry && deal.order === row[1])
			.map(({ costs }) => costs),
	),
	[FileField.Swap]: "0",
});

function readAccount(rows: ReportRow[]) {
	const line = rows
		.slice(0, HEAD_ROWS)
		.flat()
		.find((cell) => ACCOUNT_LINE.test(cell));
	const [, currency, server] = ACCOUNT_LINE.exec(line ?? "") ?? [];
	return { currency: currency ?? null, server: server ?? null };
}

const toCsv = (records: string[][]) => Papa.unparse(records, { newline: "\n" });

/** A file without the tables that JotTrade knows: a table to match by hand, or why there is none. */
function readUnknown(rows: ReportRow[], tables: ReportTable[]): ReportFile {
	if (rows.slice(0, HEAD_ROWS).flat().includes("Strategy Tester Report"))
		throw Error(
			`This is a report of the Strategy Tester, not of your trades. ${HOW_TO_EXPORT}`,
		);
	if (isAccountReport(tables))
		throw Error(
			`This is a report of the open positions only. ${HOW_TO_EXPORT}`,
		);
	const table = tables.find(isUnknownTable);
	if (!table)
		throw Error(
			`This file is not a history report of ${PLATFORM_NAME[FilePlatform.MetaTrader5]}. ${HOW_TO_EXPORT} From another platform, export a CSV file.`,
		);
	return {
		csvToMatch: toCsv([table.labels, ...table.rows]),
		note: "JotTrade does not know the columns of this MetaTrader 5 report, so match them here.",
	};
}

function readDeals(tables: ReportTable[], time: string) {
	const deals = tables.find((table) => isDealsTable(table, time))?.rows ?? [];
	return deals.map(readDeal);
}

function totalRow(deals: Deal[]): Mt5Row {
	return {
		[FileField.Ticket]: "Deals",
		[FileField.Commission]: sumOf(deals.map(({ costs }) => costs)),
		[FileField.Swap]: sumOf(deals.map(({ swap }) => swap)),
		[FileField.Result]: sumOf(deals.map(({ profit }) => profit)),
	};
}

export function readReport(rows: ReportRow[]): ReportFile {
	const tables = readTables(rows);
	const positions =
		tables.find((table) => isPositionsTable(table) && table.rows.length) ??
		tables.find(isPositionsTable);
	const open = tables.find(isOpenTable);
	const known = positions ?? open;
	const hasUnknownTable = tables.some(isUnknownTable);
	if (!known || (hasUnknownTable && !positions?.rows.length))
		return readUnknown(rows, tables);
	const deals = readDeals(tables, known.labels[0]);
	const trades = deals.filter(({ isTrade }) => isTrade);
	const closed = (positions?.rows ?? []).map(closedRow);
	const partIds = new Set(
		closed.flatMap((row) => (row[Mt5Part.Size] ? [row[FileField.Ticket]] : [])),
	);
	const stillOpen = (open?.rows ?? [])
		.filter((row) => !partIds.has(row[1]))
		.map((row) => openRow(row, deals));
	const all = [...closed, ...stillOpen];
	if (!all.length)
		throw Error(
			"This report has no positions. In the History tab, choose a longer period, then make the report again.",
		);
	return {
		report: {
			...readAccount(rows),
			csv: toCsv(
				[MT5_FORMAT.labels].concat(
					[...all, ...(trades.length ? [totalRow(trades)] : [])].map(mt5Record),
				),
			),
			closedCount: closed.length - partIds.size,
			openCount: stillOpen.length + partIds.size,
			hasUnknownTable,
			otherDeals: deals.length - trades.length,
			first: {
				symbol: all[0][FileField.Symbol] ?? "",
				openedAt: all[0][FileField.EntryDate] ?? "",
			},
		},
	};
}
