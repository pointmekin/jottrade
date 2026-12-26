import { z } from "zod";
import { REFERENCE_COLUMN } from "./adjustment-import";
import { LAST_STOP_COLUMN, LAST_TARGET_COLUMN } from "./broker-ledger";
import { MAX_IMPORT_ROWS } from "./import-source";
import {
	importDecimal,
	importUtcDate,
	subtractImportMoney,
	sumImportMoney,
} from "./import-values";

/** One piece of text on a page. `y` grows to the top, as in a PDF. */
export type StatementText = { text: string; x: number; y: number };

const sourceRow = z.record(z.string().max(80), z.string().max(500));
type SourceRow = z.infer<typeof sourceRow>;
const decimalText = z.string().max(48);

export const statementSchema = z.object({
	accountNumber: z.string().min(1).max(40),
	currency: z.string().regex(/^[A-Z]{3}$/),
	/** The first and the last day of the statement, as "2026-12-26". */
	from: z.iso.date(),
	to: z.iso.date(),
	/** What Exness says the account has, without the open trades. */
	balance: decimalText,
	trades: z.array(sourceRow).max(MAX_IMPORT_ROWS),
	entries: z.array(sourceRow).max(MAX_IMPORT_ROWS),
	openTrades: z.number().int().nonnegative(),
	cancelledOrders: z.number().int().nonnegative(),
});
export type ExnessStatement = z.infer<typeof statementSchema>;

const NOT_A_STATEMENT =
	"This PDF is not an Exness account statement. Follow the steps above to download it, then try again.";
const CHANGED_FORMAT =
	"Nothing was imported. Use the trade history CSV under “Other ways to import”.";

const LINE_TOLERANCE = 2;
const TIME = / ?(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}) ?/g;
const AFTER_DECIMALS = /(\.\d+) /g;
/** A cell is one text, but a PDF reader joins the cells that are close together. A space between thousands stays. */
const splitCells = (text: string) =>
	text
		.replace(TIME, "\n$1\n")
		.replace(AFTER_DECIMALS, "$1\n")
		.split("\n")
		.filter(Boolean);
const DATE_TIME = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;

const Section = {
	Closed: "Closed Transactions:",
	Open: "Open Trades:",
	Working: "Working Orders:",
} as const;
const SECTIONS: readonly string[] = Object.values(Section);

/** The texts of each line, from the top of the page and from the left. */
function linesOf(page: StatementText[]): string[][] {
	const lines: { y: number; items: StatementText[] }[] = [];
	for (const item of [...page].sort((a, b) => b.y - a.y)) {
		if (!item.text.trim()) continue;
		const line = lines.at(-1);
		if (line && line.y - item.y <= LINE_TOLERANCE) line.items.push(item);
		else lines.push({ y: item.y, items: [item] });
	}
	return lines.map(({ items }) =>
		items.sort((a, b) => a.x - b.x).map((item) => item.text.trim()),
	);
}

const withoutSpaces = (value: string) => value.replaceAll(" ", "");

function summaryValue(lines: string[][], label: string) {
	for (const line of lines) {
		const at = line.indexOf(label);
		const value =
			at < 0
				? null
				: importDecimal(line[at + 1] && withoutSpaces(line[at + 1]));
		if (value !== null) return value;
	}
	throw Error(NOT_A_STATEMENT);
}

function headerValue(lines: string[][], pattern: RegExp) {
	for (const text of lines.flat()) {
		const match = pattern.exec(text);
		if (match) return match.slice(1);
	}
	throw Error(NOT_A_STATEMENT);
}

const dayOf = (text: string) => {
	const [year, month, day] = text.split(" ");
	const date = importUtcDate(`${day} ${month} ${year} 00:00:00`);
	if (!date) throw Error(NOT_A_STATEMENT);
	return date.slice(0, 10);
};

type Row = { id: string; type: string; time: string; cells: string[] };

/** A row of a table starts with a position ID, a type and a time. */
function rowOf(line: string[]): Row | null {
	const cells = line.flatMap(splitCells);
	const timeAt = cells.findIndex((cell) => DATE_TIME.test(cell));
	if (!/^\d+$/.test(cells[0] ?? "") || timeAt < 2) return null;
	return {
		id: cells[0],
		type: cells.slice(1, timeAt).join(" ").toLowerCase(),
		time: cells[timeAt],
		cells: cells.slice(timeAt + 1),
	};
}

const unreadableRow = (id: string) =>
	Error(`JotTrade cannot read the record ${id}. ${CHANGED_FORMAT}`);

/** Commission and taxes are one cost in JotTrade. A swap has its own column. */
function tradeOf({ id, type, time, cells }: Row): SourceRow {
	// The second lot size is the closed part, which is the same.
	const [symbol, openPrice, lots, closeTime, exitPrice, , ...rest] = cells;
	const money = rest.slice(-4).map(withoutSpaces);
	const levels = rest.slice(0, -4).map(withoutSpaces);
	if (
		money.length < 4 ||
		levels.length > 2 ||
		!DATE_TIME.test(closeTime ?? "") ||
		money.some((value) => importDecimal(value) === null)
	)
		throw unreadableRow(id);
	const [commission, taxes, swap, profit] = money;
	// With one empty cell, the text does not say if the price is a stop or a target.
	const [stop, target] = levels.length === 2 ? levels : ["", ""];
	return {
		ticket: id,
		symbol,
		type,
		lots,
		opening_time_utc: time,
		opening_price: withoutSpaces(openPrice),
		closing_time_utc: closeTime,
		closing_price: withoutSpaces(exitPrice),
		commission: sumImportMoney([commission, taxes]),
		swap,
		profit,
		[LAST_STOP_COLUMN]: stop,
		[LAST_TARGET_COLUMN]: target,
	};
}

/** Exness starts the comment of a payment with D- or W-, and of a dividend with DIV-. */
function entryLabel(comment: string, amount: string) {
	const isNegative = amount.startsWith("-");
	if (comment.startsWith("DIV-")) return "Dividend";
	if (comment.startsWith("D-") && !isNegative) return "Deposit";
	if (comment.startsWith("W-") && isNegative) return "Withdrawal";
	return "Adjustment";
}

function entryOf({ id, time, cells }: Row): SourceRow {
	const amount = importDecimal(withoutSpaces(cells.at(-1) ?? ""));
	if (amount === null) throw unreadableRow(id);
	const comment = cells.slice(0, -1).join(" ");
	return {
		Symbol: /^DIV-(.+)-\d+$/.exec(comment)?.[1] ?? "",
		Type: entryLabel(comment, amount),
		"Adjustment date": time,
		Adjustment: amount,
		[REFERENCE_COLUMN]: `${id} ${comment}`.trim(),
	};
}

const isPendingOrder = (type: string) => /^(buy|sell) /.test(type);

function closedRows(lines: string[][]) {
	const rows: Row[] = [];
	let openTrades = 0;
	let section = "";
	for (const line of lines) {
		if (SECTIONS.includes(line[0])) section = line[0];
		const row = rowOf(line);
		if (row && section === Section.Closed) rows.push(row);
		if (row && section === Section.Open) openTrades++;
	}
	return { rows, openTrades };
}

function readTables(lines: string[][]) {
	const { rows, openTrades } = closedRows(lines);
	const isTrade = ({ type }: Row) => type === "buy" || type === "sell";
	const cancelled = rows.filter(({ type }) => isPendingOrder(type));
	return {
		trades: rows.filter(isTrade).map(tradeOf),
		entries: rows
			.filter(
				(row) =>
					!isTrade(row) &&
					!isPendingOrder(row.type) &&
					// Credit is not a part of the balance.
					row.type !== "credit",
			)
			.map(entryOf)
			.filter((entry) => entry.Adjustment !== "0"),
		openTrades,
		cancelledOrders: cancelled.length,
	};
}

const tradeMoney = (trade: SourceRow) =>
	sumImportMoney([trade.profit, trade.commission, trade.swap]);

/** Reads an Exness account statement. It fails when the trades do not add up to the total that Exness prints. */
export function parseExnessStatement(
	pages: StatementText[][],
): ExnessStatement {
	const lines = pages.flatMap(linesOf);
	const isStatement = [Section.Closed, "Summary:"].every((title) =>
		lines.some((line) => line[0] === title),
	);
	if (!isStatement) throw Error(NOT_A_STATEMENT);
	const [accountNumber] = headerValue(lines, /^Account: (\S+)$/);
	const [currency] = headerValue(lines, /^Currency: ([A-Z]{3})$/);
	const [from, to] = headerValue(
		lines,
		/^(\d{4} [A-Z][a-z]{2} \d{1,2}) - (\d{4} [A-Z][a-z]{2} \d{1,2}),/,
	);
	const tables = readTables(lines);
	const difference = subtractImportMoney(
		sumImportMoney(tables.trades.map(tradeMoney)),
		summaryValue(lines, "Closed Trade P/L:"),
	);
	if (difference !== "0")
		throw Error(
			`The trades in this statement do not add up to its total. The difference is ${difference} ${currency}. ${CHANGED_FORMAT}`,
		);
	const records = tables.trades.length + tables.entries.length;
	if (records > MAX_IMPORT_ROWS)
		throw Error(
			`This statement has ${records} records. The limit is ${MAX_IMPORT_ROWS}. Download a shorter date range, then import each file.`,
		);
	return {
		accountNumber,
		currency,
		from: dayOf(from),
		to: dayOf(to),
		balance: summaryValue(lines, "Balance:"),
		...tables,
	};
}

/** The money from before the first day of the statement. Zero when the statement has the whole history. */
export const moneyBeforeStatement = (statement: ExnessStatement) =>
	subtractImportMoney(
		statement.balance,
		sumImportMoney([
			...statement.trades.map(tradeMoney),
			...statement.entries.map((entry) => entry.Adjustment),
		]),
	);
