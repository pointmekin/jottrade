import {
	CostSign,
	type CsvFormat,
	DecimalSign,
	FileField,
	FilePlatform,
	ResultBasis,
	RowKind,
	SizeUnit,
} from "./csv-format";

/** The part of an open position that is already closed. */
export const Mt5Part = {
	Size: "Closed volume",
	Date: "Part closed",
	Price: "Part close price",
	Profit: "Part profit",
} as const;

const COLUMNS = {
	[FileField.Ticket]: "Position",
	[FileField.Symbol]: "Symbol",
	[FileField.Side]: "Type",
	[FileField.Size]: "Volume",
	[FileField.EntryDate]: "Opened",
	[FileField.EntryPrice]: "Open price",
	[FileField.Stop]: "S / L",
	[FileField.Target]: "T / P",
	[FileField.ExitDate]: "Closed",
	[FileField.ExitPrice]: "Close price",
	[FileField.Commission]: "Commission",
	[FileField.Swap]: "Swap",
	[FileField.Result]: "Profit",
	[FileField.Status]: "Status",
} as const;
type Mt5Field = keyof typeof COLUMNS;

/**
 * The table that JotTrade makes from a report. The names do not come from the report,
 * because the terminal writes them in the language of the trader.
 */
export const MT5_FORMAT: CsvFormat = {
	platform: FilePlatform.MetaTrader5,
	labels: [...Object.values(COLUMNS), ...Object.values(Mt5Part)],
	columns: COLUMNS,
	timeZone: null,
	dateOrder: null,
	decimalSign: DecimalSign.Point,
	sizeUnit: SizeUnit.Native,
	feeSign: CostSign.Signed,
	swapSign: CostSign.Signed,
	resultBasis: ResultBasis.BeforeFees,
	rowKind: RowKind.Trades,
	sideWords: {},
	account: null,
};

export type Mt5Row = Partial<
	Record<Mt5Field | (typeof Mt5Part)[keyof typeof Mt5Part], string>
>;

/** One record of the table, in the order of `MT5_FORMAT.labels`. */
export const mt5Record = (row: Mt5Row) => [
	...(Object.keys(COLUMNS) as Mt5Field[]).map((field) => row[field] ?? ""),
	...Object.values(Mt5Part).map((part) => row[part] ?? ""),
];
