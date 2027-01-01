import Papa from "papaparse";

/** An invented Flex Query. No account of Interactive Brokers made it. */
export type InventedFill = {
	id: string;
	/** The order. Two fills can have the same one. */
	order?: string;
	symbol: string;
	at: string;
	/** With a minus for a sale, as in the file. */
	size: number;
	price: string;
	fee?: string;
	tax?: string;
	result?: string;
	effect?: string;
	asset?: string;
	currency?: string;
	level?: string;
	account?: string;
	cancels?: string;
};

const COLUMNS = [
	"ClientAccountID",
	"CurrencyPrimary",
	"FXRateToBase",
	"AssetClass",
	"Symbol",
	"Conid",
	"TradeID",
	"Multiplier",
	"DateTime",
	"TradeDate",
	"TransactionType",
	"Quantity",
	"TradePrice",
	"Taxes",
	"IBCommission",
	"IBCommissionCurrency",
	"Open/CloseIndicator",
	"Notes/Codes",
	"FifoPnlRealized",
	"OrigTradeID",
	"Buy/Sell",
	"IBOrderID",
	"IBExecID",
	"LevelOfDetail",
];

const conidOf = (symbol: string) =>
	String(
		[...symbol].reduce((sum, letter) => sum * 7 + letter.charCodeAt(0), 1),
	);

function recordOf(fill: InventedFill) {
	const { size, cancels, currency = "USD" } = fill;
	// A cancellation keeps the side of its trade and turns the size around.
	const isSale = cancels ? size > 0 : size < 0;
	return [
		fill.account ?? "U0000001",
		currency,
		"1",
		fill.asset ?? "STK",
		fill.symbol,
		conidOf(fill.symbol),
		fill.id,
		"1",
		fill.at,
		fill.at.slice(0, 8),
		cancels ? "TradeCancel" : "ExchTrade",
		String(size),
		fill.price,
		fill.tax ?? "0",
		fill.fee ?? "0",
		currency,
		fill.effect ?? "",
		cancels ? "Ca" : "",
		fill.result ?? "0",
		cancels ?? "",
		`${isSale ? "SELL" : "BUY"}${cancels ? " (Ca.)" : ""}`,
		fill.order ?? `9${fill.id}`,
		`0000aaaa.${fill.id}.01.01`,
		fill.level ?? "EXECUTION",
	];
}

export function flexQuery(fills: InventedFill[], without: string[] = []) {
	const kept = COLUMNS.map((name) => !without.includes(name));
	const keep = (cells: string[]) => cells.filter((_, index) => kept[index]);
	return Papa.unparse(
		[keep(COLUMNS), ...fills.map((fill) => keep(recordOf(fill)))],
		{ quotes: true, newline: "\n" },
	);
}

/**
 * ALFA: one order with two equal fills in one second, then a partial close.
 * BRVO: a closed trade with a tax. CHRL: a sale of 150 that closes 100 and opens a short of 50.
 */
export const FIRST_FILLS: InventedFill[] = [
	{
		id: "101",
		order: "77",
		symbol: "ALFA",
		at: "20260413;093005",
		size: 50,
		price: "190",
		fee: "-0.5",
		effect: "O",
	},
	{
		id: "102",
		order: "77",
		symbol: "ALFA",
		at: "20260413;093005",
		size: 50,
		price: "190",
		fee: "-0.5",
		effect: "O",
	},
	{
		id: "103",
		symbol: "ALFA",
		at: "20260414;110000",
		size: -40,
		price: "195",
		fee: "-0.6",
		result: "199",
		effect: "C",
	},
	{
		id: "201",
		symbol: "BRVO",
		at: "20260413;100000",
		size: 10,
		price: "400",
		fee: "-1",
		effect: "O",
	},
	{
		id: "202",
		symbol: "BRVO",
		at: "20260413;143000",
		size: -10,
		price: "395.5",
		fee: "-1",
		tax: "-0.1",
		result: "-47.1",
		effect: "C",
	},
	{
		id: "301",
		symbol: "CHRL",
		at: "20260413;101500",
		size: 100,
		price: "50",
		fee: "-1",
		effect: "O",
	},
	{
		id: "302",
		symbol: "CHRL",
		at: "20260415;101500",
		size: -150,
		price: "52",
		fee: "-1.5",
		result: "198",
		effect: "C;O",
	},
];
/** The next period: ALFA and the short in CHRL close. */
export const NEXT_FILLS: InventedFill[] = [
	{
		id: "104",
		symbol: "ALFA",
		at: "20260504;100000",
		size: -60,
		price: "200",
		fee: "-0.6",
		result: "598.8",
		effect: "C",
	},
	{
		id: "303",
		symbol: "CHRL",
		at: "20260505;120000",
		size: 50,
		price: "51",
		fee: "-0.5",
		result: "49",
		effect: "C",
	},
];
export const OTHER_ROWS: InventedFill[] = [
	{
		id: "401",
		symbol: "SPY   260619C00500000",
		at: "20260413;120000",
		size: 1,
		price: "5",
		asset: "OPT",
		effect: "O",
	},
	{
		id: "402",
		symbol: "EUR.USD",
		at: "20260413;120500",
		size: -2000,
		price: "1.17",
		asset: "CASH",
	},
	{
		id: "403",
		symbol: "DLTA",
		at: "20260413;121000",
		size: 5,
		price: "20",
		currency: "EUR",
		effect: "O",
	},
];
