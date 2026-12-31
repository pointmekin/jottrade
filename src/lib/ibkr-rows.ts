import { cellOf } from "./csv-facts";
import { type CsvFormat, FileField } from "./csv-format";
import { positive, type Reader, readTimes, rowReader } from "./csv-reader";
import type { FileContext } from "./csv-result";
import type { FileRow } from "./csv-rows";
import type { CsvTable, TableRow } from "./csv-table";
import {
	type Fill,
	FillEffect,
	type FillPosition,
	OpeningQuestion,
	positionsOfFills,
	recordedStart,
} from "./fill-positions";
import { IbkrColumn } from "./ibkr-format";
import { type BrokerTrade, ImportKind, LeftOut } from "./import-batch";
import {
	type ImportRowIssue,
	subtractImportMoney,
	sumImportMoney,
} from "./import-values";
import { positionTotals, replayPosition } from "./position";
import { TradeSide, TradeStatus } from "./trade";

/** Bonds have a price in percent, and warrants are near to options, so JotTrade does not guess. */
const KNOWN_ASSETS = new Set(["STK", "FUT", "CFD", "CRYPTO", "CMDTY", "FUND"]);
const EFFECTS: Record<string, FillEffect> = {
	O: FillEffect.Open,
	C: FillEffect.Close,
	"C;O": FillEffect.Reverse,
};

export type FillRow = FileRow & {
	question?: OpeningQuestion;
	/** What the row is, when it is not a trade. */
	reason?: string;
};

function leftOutOf(row: TableRow, format: CsvFormat, currency: string) {
	const asset = row.source[IbkrColumn.Asset] ?? "";
	if (
		format.account !== null &&
		cellOf(row, format, FileField.Account) !== format.account
	)
		return LeftOut.OtherAccount;
	if (asset.includes("OP")) return LeftOut.Option;
	if (asset === "CASH") return LeftOut.Conversion;
	if (!KNOWN_ASSETS.has(asset)) return LeftOut.UnknownAsset;
	return cellOf(row, format, FileField.Currency) === currency
		? null
		: LeftOut.OtherCurrency;
}

function sideOfFill(reader: Reader) {
	const side = reader.cell(FileField.Side);
	if (side !== "BUY" && side !== "SELL")
		reader.issue(FileField.Side, `"${side}" is not BUY or SELL.`);
	return side === "SELL" ? TradeSide.Short : TradeSide.Long;
}

function readFill(row: TableRow, format: CsvFormat, currency: string) {
	const reader = rowReader(row, format);
	const { cell, issues } = reader;
	const number = cell(FileField.Ticket);
	if (!number) reader.issue(FileField.Ticket, "This fill has no number.");
	const cancels = row.source[IbkrColumn.Cancels];
	if (cancels)
		reader.issue(
			FileField.Ticket,
			`It cancels trade ${cancels}, which is not in this file. Export a period with both, or correct that trade by hand.`,
		);
	const paidIn = row.source[IbkrColumn.CommissionCurrency];
	const costs = [FileField.Commission, FileField.Fees].map(
		(field) => reader.amount(field) ?? "0",
	);
	if (paidIn && paidIn !== currency && Number(costs[0]))
		reader.issue(FileField.Commission, `This cost is in ${paidIn}.`);
	const result = reader.amount(FileField.Result);
	if (result === null && !issues.length)
		reader.issue(FileField.Result, "A value is required.");
	if (!reader.cell(FileField.EntryDate).includes(":"))
		reader.issue(FileField.EntryDate, "This fill has no time of the day.");
	const fill: Fill = {
		number,
		symbol: cell(FileField.Symbol).toUpperCase(),
		side: sideOfFill(reader),
		executedAt: readTimes(reader, false).entryDate,
		price: positive(reader, FileField.EntryPrice),
		quantity: positive(reader, FileField.Size),
		costs: sumImportMoney(costs),
		result: result ?? "0",
		effect: EFFECTS[row.source[IbkrColumn.Effect] ?? ""] ?? null,
	};
	return { fill, rowNumber: row.rowNumber, issues };
}
type ReadFill = ReturnType<typeof readFill>;

/** The recorded position that was open when the first fill of the file came. */
function recordedPosition(fills: Fill[], stored: BrokerTrade[]) {
	const [{ symbol, executedAt }] = fills;
	const [latest] = stored
		.filter(
			(trade) =>
				trade.symbol === symbol &&
				trade.entryDate < executedAt &&
				(trade.exitDate === null || trade.exitDate >= executedAt),
		)
		.sort((a, b) => (a.entryDate < b.entryDate ? 1 : -1));
	return latest ? recordedStart(latest, executedAt) : null;
}

function tradeOf(
	position: FillPosition,
	{ source, accountCurrency }: FileContext,
): BrokerTrade | null {
	const { side, symbol, costs, legs, ticket } = position;
	const replay = replayPosition(
		side,
		legs.map((leg) => ({
			...leg,
			executedAt: new Date(leg.executedAt),
			exitQuoteToAccountRate: undefined,
			brokerRealizedPnl: leg.realizedPnl,
		})),
		{ symbol, accountCurrency },
	);
	if (!replay.ok) return null;
	const totals = positionTotals(side, replay.steps);
	const isClosed = totals.status === TradeStatus.Closed;
	// The exact sum, because `positionTotals` rounds each fill to a cent.
	const netPnl = sumImportMoney(
		legs.map(({ realizedPnl }) => realizedPnl ?? "0"),
	);
	return {
		...totals,
		kind: ImportKind.Trades,
		symbol,
		side,
		entryDate: totals.entryDate.toISOString(),
		exitDate: totals.exitDate?.toISOString() ?? null,
		fees: subtractImportMoney("0", costs),
		netPnl: isClosed ? netPnl : null,
		brokerSource: source,
		brokerTicket: ticket,
		brokerProfit: isClosed ? subtractImportMoney(netPnl, costs) : null,
		brokerCommission: costs,
		brokerSwap: null,
		brokerCloseReason: null,
		importHash: null,
		pnlCalculation: null,
		fills: legs,
	};
}

/** Who sold or bought what, for a fill without its opening. */
function unopenedReason({ symbol, fills }: FillPosition) {
	const isSale = fills.at(-1)?.side === TradeSide.Short;
	const [closes, opening] = isSale
		? ["sells", "purchase"]
		: ["buys back", "short sale"];
	return `This file ${closes} more ${symbol} than JotTrade knows. Is the ${opening} in an older file? Leave this out, import the older file, then import this file again. Did the position come from a transfer or a split? Leave this out, and log the trade by hand.`;
}

function positionRow(
	position: FillPosition,
	context: FileContext,
): Omit<FillRow, "rowNumber"> {
	const { question, symbol, fills, ticket, hints } = position;
	const source = {
		Position: ticket,
		Symbol: symbol,
		Fills: fills.map(({ number }) => number).join(" "),
	};
	const base = { source, hints, levels: null, issues: [] };
	if (question === OpeningQuestion.Unopened)
		return {
			...base,
			record: null,
			question,
			reason: unopenedReason(position),
		};
	const record = tradeOf(position, context);
	if (!record)
		return {
			...base,
			record,
			issues: [
				{ column: "Fills", message: `The fills of ${symbol} do not fit.` },
			],
		};
	return {
		...base,
		record,
		...(question && {
			question,
			reason: `This file sells more ${symbol} than JotTrade knows, and it does not say why. Is it a short? Add it. Was it a purchase in an older file, or a transfer? Leave it out, and import the older file first.`,
		}),
	};
}

/** One fill that JotTrade cannot read changes each position after it, so the contract waits. */
function unreadableRow(fills: ReadFill[]): Omit<FillRow, "rowNumber"> {
	const issues = fills.flatMap(({ rowNumber, issues }): ImportRowIssue[] =>
		issues.map(({ column, message }) => ({
			column: `Fill ${rowNumber - 1}, ${column}`,
			message,
		})),
	);
	const { symbol } = fills[0].fill;
	return {
		source: {
			Symbol: symbol,
			Fills: fills.map(({ fill }) => fill.number).join(" "),
		},
		hints: [],
		levels: null,
		record: null,
		issues,
		reason: `JotTrade cannot read each fill of ${symbol}, so it cannot make its trades. Leave it out, or export the file again.`,
	};
}

/**
 * The positions of a Flex Query. `stored` has the trades of earlier files, so that a position
 * goes on. JotTrade reads it from the first fill of this file on, and never adds a fill twice.
 */
export function readFillRows(
	table: CsvTable,
	format: CsvFormat,
	context: FileContext,
	stored: BrokerTrade[] = [],
): { rows: FillRow[]; total: { inFile: string; ofRows: string } } {
	const { accountCurrency } = context;
	const contracts = new Map<string, ReadFill[]>();
	const leftOut: Omit<FillRow, "rowNumber">[] = [];
	for (const row of table.rows) {
		const reason = leftOutOf(row, format, accountCurrency);
		if (reason) {
			const source = Object.fromEntries(
				Object.entries(row.source).filter(
					([column]) => column !== IbkrColumn.Contract,
				),
			);
			leftOut.push({ source, leftOut: reason, issues: [], record: null });
			continue;
		}
		const contract = row.source[IbkrColumn.Contract] ?? "";
		const group = contracts.get(contract) ?? [];
		contracts.set(contract, group);
		group.push(readFill(row, format, accountCurrency));
	}
	const own = stored.filter(
		({ brokerSource, fills }) => brokerSource === context.source && fills,
	);
	const all = [...contracts.values()];
	const results: string[] = [];
	const rows = all.flatMap((group) => {
		if (group.some(({ issues }) => issues.length))
			return [unreadableRow(group)];
		// Fills of one second keep the order of the file.
		const fills = group
			.map(({ fill }) => fill)
			.sort((a, b) => Date.parse(a.executedAt) - Date.parse(b.executedAt));
		return positionsOfFills(fills, recordedPosition(fills, own)).map(
			(position) => {
				const row = positionRow(position, context);
				if (row.record) results.push(position.result);
				return row;
			},
		);
	});
	return {
		rows: [...rows, ...leftOut].map((row, index) => ({
			...row,
			rowNumber: index + 1,
		})),
		total: {
			inFile: sumImportMoney(all.flat().map(({ fill }) => fill.result)),
			ofRows: sumImportMoney(results),
		},
	};
}
