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

/** What a fill has that no field of a matched file has. */
export const IbkrColumn = {
	Contract: "Contract",
	Asset: "Asset class",
	CommissionCurrency: "Commission currency",
	Effect: "Open or close",
	/** Filled only for a cancellation whose trade is not in the file. */
	Cancels: "Cancels",
} as const;

const COLUMNS = {
	[FileField.Ticket]: "Trade ID",
	[FileField.Symbol]: "Symbol",
	[FileField.Side]: "Buy or sell",
	[FileField.Size]: "Quantity",
	[FileField.EntryDate]: "Date and time",
	[FileField.EntryPrice]: "Price",
	[FileField.Commission]: "Commission",
	[FileField.Fees]: "Taxes",
	[FileField.Result]: "Realized P/L",
	[FileField.Currency]: "Currency",
	[FileField.Account]: "Account",
} as const;

/** Interactive Brokers writes the time of New York for most accounts. */
export const IBKR_TIME_ZONE = "America/New_York";

/** The table that JotTrade makes from a Flex Query, with one row for each fill. */
export const IBKR_FORMAT: CsvFormat = {
	platform: FilePlatform.InteractiveBrokers,
	labels: [...Object.values(COLUMNS), ...Object.values(IbkrColumn)],
	columns: COLUMNS,
	timeZone: IBKR_TIME_ZONE,
	dateOrder: null,
	decimalSign: DecimalSign.Point,
	sizeUnit: SizeUnit.Native,
	feeSign: CostSign.Signed,
	swapSign: CostSign.Signed,
	resultBasis: ResultBasis.AfterFees,
	rowKind: RowKind.Fills,
	sideWords: {},
	account: null,
};

export type IbkrRow = Record<
	keyof typeof COLUMNS | (typeof IbkrColumn)[keyof typeof IbkrColumn],
	string
>;

/** One record of the table, in the order of `IBKR_FORMAT.labels`. */
export const ibkrRecord = (row: IbkrRow) => [
	...(Object.keys(COLUMNS) as (keyof typeof COLUMNS)[]).map(
		(field) => row[field],
	),
	...Object.values(IbkrColumn).map((column) => row[column]),
];
