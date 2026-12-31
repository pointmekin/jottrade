import { z } from "zod";
import { isNamedTimeZone } from "./date";
import { TradeSide } from "./trade";

/** What JotTrade can read from a column of a CSV file. */
export const FileField = {
	Symbol: "symbol",
	Side: "side",
	EntryDate: "entryDate",
	EntryTime: "entryTime",
	EntryPrice: "entryPrice",
	Size: "size",
	ExitDate: "exitDate",
	ExitTime: "exitTime",
	ExitPrice: "exitPrice",
	Result: "result",
	Commission: "commission",
	Fees: "fees",
	Swap: "swap",
	Stop: "stop",
	Target: "target",
	Ticket: "ticket",
	Status: "status",
	Account: "account",
	Currency: "currency",
} as const;
export type FileField = (typeof FileField)[keyof typeof FileField];

export const FIELD_LABEL: Record<FileField, string> = {
	[FileField.Symbol]: "Symbol",
	[FileField.Side]: "Side",
	[FileField.EntryDate]: "Opened",
	[FileField.EntryTime]: "Time opened",
	[FileField.EntryPrice]: "Entry price",
	[FileField.Size]: "Size",
	[FileField.ExitDate]: "Closed",
	[FileField.ExitTime]: "Time closed",
	[FileField.ExitPrice]: "Exit price",
	[FileField.Result]: "Result",
	[FileField.Commission]: "Commission",
	[FileField.Fees]: "Other fees",
	[FileField.Swap]: "Swap or funding",
	[FileField.Stop]: "Stop",
	[FileField.Target]: "Target",
	[FileField.Ticket]: "Trade number",
	[FileField.Status]: "Status",
	[FileField.Account]: "Account",
	[FileField.Currency]: "Currency",
};

export const REQUIRED_FIELDS: readonly FileField[] = [
	FileField.Symbol,
	FileField.Side,
	FileField.EntryDate,
	FileField.EntryPrice,
	FileField.Size,
];

export const DateOrder = { DayFirst: "day", MonthFirst: "month" } as const;
export type DateOrder = (typeof DateOrder)[keyof typeof DateOrder];

export const DecimalSign = { Point: "point", Comma: "comma" } as const;
export type DecimalSign = (typeof DecimalSign)[keyof typeof DecimalSign];

export const SizeUnit = {
	/** Lots, contracts or shares, as JotTrade shows the symbol. */
	Native: "native",
	/** 100,000 units of a forex pair are one lot. */
	Units: "units",
} as const;
export type SizeUnit = (typeof SizeUnit)[keyof typeof SizeUnit];

export const CostSign = {
	/** 5.00 is a cost. */
	Cost: "cost",
	/** -5.00 is a cost. */
	Signed: "signed",
} as const;
export type CostSign = (typeof CostSign)[keyof typeof CostSign];

export const ResultBasis = { AfterFees: "net", BeforeFees: "gross" } as const;
export type ResultBasis = (typeof ResultBasis)[keyof typeof ResultBasis];

export const RowKind = { Trades: "trades", Fills: "fills" } as const;
export type RowKind = (typeof RowKind)[keyof typeof RowKind];

/** A platform whose own file JotTrade reads, so nobody has to match its columns. */
export const FilePlatform = {
	MetaTrader5: "mt5",
	InteractiveBrokers: "ibkr",
} as const;
export type FilePlatform = (typeof FilePlatform)[keyof typeof FilePlatform];

export const PLATFORM_NAME: Record<FilePlatform, string> = {
	[FilePlatform.MetaTrader5]: "MetaTrader 5",
	[FilePlatform.InteractiveBrokers]: "Interactive Brokers",
};

/** What a word in the side column means. */
export const SideWord = { ...TradeSide, LeaveOut: "leave-out" } as const;
export type SideWord = (typeof SideWord)[keyof typeof SideWord];

export const MAX_LABEL = 80;
export const MAX_COLUMNS = 200;
export const FORMAT_NAME_MAX = 60;
export const FORMAT_LIMIT = 50;
const label = z.string().min(1).max(MAX_LABEL);

/** How to read one kind of CSV file. The names of the columns belong to it. */
export const csvFormatSchema = z.object({
	platform: z.enum(FilePlatform).optional(),
	labels: z.array(label).min(2).max(MAX_COLUMNS),
	columns: z.partialRecord(z.enum(FileField), label),
	timeZone: z.string().max(80).refine(isNamedTimeZone).nullable(),
	dateOrder: z.enum(DateOrder).nullable(),
	decimalSign: z.enum(DecimalSign).nullable(),
	sizeUnit: z.enum(SizeUnit),
	feeSign: z.enum(CostSign),
	swapSign: z.enum(CostSign),
	resultBasis: z.enum(ResultBasis).nullable(),
	rowKind: z.enum(RowKind).nullable(),
	sideWords: z.record(z.string().max(60), z.enum(SideWord)),
	account: z.string().max(200).nullable(),
});
export type CsvFormat = z.infer<typeof csvFormatSchema>;

export const formatNameSchema = z.string().trim().min(1).max(FORMAT_NAME_MAX);

export type SavedFormat = { id: number; name: string; format: CsvFormat };

/** The format of one staged file, with what the file says about itself. */
export type BatchFormat = CsvFormat & {
	name: string | null;
	/** The total at the end of the file, and the total of the rows. */
	total: { inFile: string; ofRows: string } | null;
};

const comparable = (labels: readonly string[]) =>
	JSON.stringify(labels.map((name) => name.toLowerCase()));

export const hasSameColumns = (a: readonly string[], b: readonly string[]) =>
	comparable(a) === comparable(b);

/** A saved matching with the names as this file writes them, for example "symbol" and "Symbol". */
export function withLabels(format: CsvFormat, labels: string[]): CsvFormat {
	const columns = Object.fromEntries(
		Object.entries(format.columns).flatMap(([field, name]) => {
			const label = labels[format.labels.indexOf(name)];
			return label ? [[field, label]] : [];
		}),
	);
	return { ...format, labels, columns };
}

/** The text that names a set of columns. Its hash is the source name of the format. */
export const columnsKey = comparable;

/** ", with times in Asia/Tokyo". Empty when each time in the file has its own time zone. */
export const zoneText = ({ timeZone }: Pick<CsvFormat, "timeZone">) =>
	timeZone ? `, with times in ${zoneName(timeZone)}` : "";
export const zoneName = (timeZone: string) => timeZone.replaceAll("_", " ");

export const isMatched = (format: CsvFormat, field: FileField) =>
	Boolean(format.columns[field]);

export const hasCosts = (format: CsvFormat) =>
	[FileField.Commission, FileField.Fees, FileField.Swap].some((field) =>
		isMatched(format, field),
	);
