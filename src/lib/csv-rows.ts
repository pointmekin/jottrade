import Decimal from "decimal.js";
import type { SavedSymbol } from "./contract";
import { cellOf, splitTotals } from "./csv-facts";
import {
	type CsvFormat,
	DecimalSign,
	FileField,
	FilePlatform,
	SideWord,
	SizeUnit,
} from "./csv-format";
import {
	optionalPrice,
	positive,
	type Reader,
	readTimes,
	rowReader,
} from "./csv-reader";
import {
	contractOf,
	type FileContext,
	readCosts,
	readResult,
} from "./csv-result";
import { isCancelled, isNotFilled, sideOf } from "./csv-sides";
import type { CsvTable, TableRow } from "./csv-table";
import { readAmount } from "./csv-values";
import {
	type BrokerTrade,
	type FileRowFacts,
	ImportKind,
	LeftOut,
} from "./import-batch";
import { returnOf } from "./import-record";
import {
	type ImportRowIssue,
	subtractImportMoney,
	sumImportMoney,
} from "./import-values";
import { QuantityUnit } from "./instruments";
import { withPartialClose } from "./mt5-rows";
import { TradeSide, TradeStatus } from "./trade";
import { resolveRiskInstrument } from "./trade-risk";

export type FileRow = TableRow &
	Pick<FileRowFacts, "hints" | "leftOut" | "levels"> & {
		issues: ImportRowIssue[];
		record: BrokerTrade | null;
	};

function readSize(
	reader: Reader,
	symbol: string,
	side: TradeSide,
	saved: SavedSymbol[],
) {
	const text = reader.amount(FileField.Size);
	// A platform can write the size of a short with a minus.
	const isShortSize =
		text !== null && side === TradeSide.Short && text.startsWith("-");
	const size = isShortSize ? text.slice(1) : positive(reader, FileField.Size);
	if (reader.format.sizeUnit === SizeUnit.Native || !symbol) return size;
	const contract = contractOf(symbol, saved);
	const { spec } = resolveRiskInstrument(
		symbol,
		contract.confirmedUnitQuoteCurrency,
		contract.pointValue,
		contract,
	);
	return spec.quantityUnit === QuantityUnit.Lots
		? new Decimal(size).div(spec.contractSize).toFixed()
		: size;
}

function readSide(reader: Reader) {
	const text = reader.cell(FileField.Side);
	const side = sideOf(text, reader.format);
	if (!text) reader.issue(FileField.Side, "A side is required.");
	else if (!side)
		reader.issue(
			FileField.Side,
			`JotTrade does not know if "${text}" is long or short.`,
		);
	return side === TradeSide.Short ? TradeSide.Short : TradeSide.Long;
}

function checkCurrency(reader: Reader, accountCurrency: string) {
	const currency = reader.cell(FileField.Currency).toUpperCase();
	if (currency && currency !== accountCurrency)
		reader.issue(
			FileField.Currency,
			`This row is in ${currency}, and the account is in ${accountCurrency}.`,
		);
}

/** An open trade can have the price of now in the column of the exit. */
function isClosedRow(reader: Reader) {
	const status = reader.cell(FileField.Status);
	if (reader.cell(FileField.ExitDate) || /^closed?\b/i.test(status))
		return true;
	if (/^open\b/i.test(status)) return false;
	if (optionalPrice(reader, FileField.ExitPrice) !== null) return true;
	// Some files write a word such as "Open" in the result of an open trade.
	const result = readAmount(
		reader.cell(FileField.Result),
		reader.format.decimalSign ?? DecimalSign.Point,
	);
	if (Number(result))
		reader.hints.push(
			"This row has a result and no close, so JotTrade reads an open trade and does not count the result.",
		);
	return false;
}

function readTrade(
	row: TableRow,
	format: CsvFormat,
	context: FileContext,
): FileRow {
	const reader = rowReader(row, format);
	const { cell, issues, hints } = reader;
	const symbol = cell(FileField.Symbol).toUpperCase();
	if (!symbol) reader.issue(FileField.Symbol, "A symbol is required.");
	const side = readSide(reader);
	const entryPrice = positive(reader, FileField.EntryPrice);
	const quantity = readSize(reader, symbol, side, context.savedSymbols);
	const isClosed = isClosedRow(reader);
	const { entryDate, exitDate } = readTimes(reader, isClosed);
	const exitPrice = isClosed ? positive(reader, FileField.ExitPrice) : null;
	checkCurrency(reader, context.accountCurrency);
	const { commission, swap } = readCosts(reader, context.accountCurrency);
	const costs = sumImportMoney([commission ?? "0", swap ?? "0"]);
	const priced = { symbol, side, entryPrice, quantity, exitDate, exitPrice };
	const result = readResult(reader, priced, costs, context);
	const stop = optionalPrice(reader, FileField.Stop);
	const target = optionalPrice(reader, FileField.Target);
	const facts: BrokerTrade = {
		kind: ImportKind.Trades,
		...priced,
		status: isClosed ? TradeStatus.Closed : TradeStatus.Open,
		entryDate,
		fees: subtractImportMoney("0", costs),
		netPnl: result?.netPnl ?? null,
		returnPercent: returnOf(side, entryPrice, exitPrice),
		brokerSource: context.source,
		brokerTicket: cell(FileField.Ticket) || null,
		brokerProfit: result?.profit ?? null,
		brokerCommission: commission,
		brokerSwap: swap,
		brokerCloseReason: null,
		importHash: null,
		pnlCalculation: result?.calculation ?? null,
	};
	const record =
		format.platform === FilePlatform.MetaTrader5
			? withPartialClose(reader, facts)
			: facts;
	return {
		...row,
		issues,
		hints,
		levels: stop || target ? { stop, target } : null,
		record: issues.length ? null : record,
	};
}

function leftOutReason(row: TableRow, format: CsvFormat): LeftOut | null {
	const cell = (field: FileField) => cellOf(row, format, field);
	if (format.account !== null && cell(FileField.Account) !== format.account)
		return LeftOut.OtherAccount;
	const status = cell(FileField.Status);
	if (isCancelled(status) || isCancelled(cell(FileField.Side)))
		return LeftOut.Cancelled;
	if (isNotFilled(status)) return LeftOut.NotFilled;
	return sideOf(cell(FileField.Side), format) === SideWord.LeaveOut
		? LeftOut.Side
		: null;
}

const leftOutRow = (row: TableRow, leftOut: LeftOut): FileRow => ({
	...row,
	leftOut,
	issues: [],
	record: null,
});

/** Reads each row of a file with matched columns, in the order of the file. */
export function readFileRows(
	table: CsvTable,
	format: CsvFormat,
	context: FileContext,
): FileRow[] {
	const { rows, totals } = splitTotals(table, format);
	return [
		...rows.map((row) => {
			const leftOut = leftOutReason(row, format);
			return leftOut
				? leftOutRow(row, leftOut)
				: readTrade(row, format, context);
		}),
		...totals.map((row) => leftOutRow(row, LeftOut.Total)),
	];
}

/** The total that the file writes at its end, next to the total of the rows above it. */
export function fileTotal(rows: FileRow[], format: CsvFormat) {
	const amountOf = (row: FileRow) =>
		readAmount(
			cellOf(row, format, FileField.Result),
			format.decimalSign ?? DecimalSign.Point,
		);
	const inFile = rows
		.filter((row) => row.leftOut === LeftOut.Total)
		.flatMap((row) => amountOf(row) ?? [])
		.at(-1);
	if (inFile === undefined) return null;
	const ofRows = sumImportMoney(
		rows.filter((row) => !row.leftOut).flatMap((row) => amountOf(row) ?? []),
	);
	return { inFile, ofRows };
}
