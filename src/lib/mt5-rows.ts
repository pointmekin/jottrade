import Decimal from "decimal.js";
import { cellOf } from "./csv-facts";
import { type CsvFormat, DecimalSign, FileField } from "./csv-format";
import type { Reader } from "./csv-reader";
import type { FileRow } from "./csv-rows";
import { readAmount, readFileTime } from "./csv-values";
import { type BrokerTrade, LeftOut } from "./import-batch";
import { sumImportMoney } from "./import-values";
import { Mt5Part } from "./mt5-format";
import { ExecutionKind } from "./position";
import { TradeStatus } from "./trade";

const amountOf = (text: string | undefined) =>
	readAmount(text ?? "", DecimalSign.Point);

/** The fills of a position that is partly closed: its entry, and the part that is closed. */
export function withPartialClose(
	reader: Reader,
	record: BrokerTrade,
): BrokerTrade {
	const { row, format, issues, hints } = reader;
	const isPartlyClosed =
		record.status === TradeStatus.Open && Boolean(row.source[Mt5Part.Size]);
	// An empty list tells the import that the trade has no fills any more.
	if (!isPartlyClosed) return { ...record, fills: [] };
	const [quantity, price, profit] = [
		Mt5Part.Size,
		Mt5Part.Price,
		Mt5Part.Profit,
	].map((column) => amountOf(row.source[column]));
	const executedAt = readFileTime(
		row.source[Mt5Part.Date] ?? "",
		"",
		null,
		format.timeZone,
	)?.instants.find((at) => at >= record.entryDate);
	const isReadable =
		quantity &&
		price &&
		profit !== null &&
		executedAt &&
		new Decimal(quantity).gt(0) &&
		new Decimal(quantity).lt(record.quantity) &&
		new Decimal(price).gt(0);
	if (!isReadable) {
		issues.push({
			column: Mt5Part.Size,
			message: "JotTrade cannot read the part that is closed.",
		});
		return record;
	}
	hints.push(
		`${quantity} of ${record.quantity} is closed. Its result counts now, and the rest stays open.`,
	);
	const fill = { exitQuoteToAccountRate: null, sourceTradeId: null };
	return {
		...record,
		brokerProfit: profit,
		fills: [
			{
				...fill,
				kind: ExecutionKind.Entry,
				executedAt: record.entryDate,
				price: record.entryPrice,
				quantity: record.quantity,
				fees: "0",
				realizedPnl: null,
			},
			{
				...fill,
				kind: ExecutionKind.Exit,
				executedAt,
				price,
				quantity,
				// A fill has no negative fee, and a swap can be a credit. The result has it.
				fees: Decimal.max(record.fees, 0).toFixed(),
				realizedPnl: sumImportMoney([
					profit,
					record.brokerCommission ?? "0",
					record.brokerSwap ?? "0",
				]),
			},
		],
	};
}

/** The total of the deals next to the total of the positions, both after costs. */
export function mt5Total(rows: FileRow[], format: CsvFormat) {
	const netOf = (row: FileRow) =>
		sumImportMoney([
			...[FileField.Commission, FileField.Swap, FileField.Result].map(
				(field) => amountOf(cellOf(row, format, field)) ?? "0",
			),
			amountOf(row.source[Mt5Part.Profit]) ?? "0",
		]);
	const deals = rows.find((row) => row.leftOut === LeftOut.Total);
	if (!deals) return null;
	return {
		inFile: netOf(deals),
		ofRows: sumImportMoney(rows.filter((row) => !row.leftOut).map(netOf)),
	};
}
