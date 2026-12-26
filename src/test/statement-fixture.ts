import {
	parseExnessStatement,
	type StatementText,
} from "@/lib/exness-statement";

/** One table row: the text and its place from the left, as Exness prints it. */
type Line = [x: number, text: string][];

const TITLE = "Closed Transactions:";
const COLUMNS = [
	20, 65, 110, 185, 235, 280, 390, 435, 470, 510, 555, 600, 645, 690,
];
const LAST_COLUMN = 740;
/** The last cell of a row is always at the right edge. */
const cellsOf = (texts: string[]): Line =>
	texts.map((text, index) => [
		index > 0 && index === texts.length - 1 ? LAST_COLUMN : COLUMNS[index],
		text,
	]);

/** The PDF puts the size and the close time in one text. */
export const orderRow = ({
	ticket,
	type = "buy",
	opened,
	symbol = "EURUSDm",
	price = "1.10000",
	lots = "0.10",
	closed,
	closePrice = "1.10500",
	levels = ["1.09000", "1.12000"],
	costs = ["0.00", "0.00", "0.00"],
	profit,
}: {
	ticket: string;
	type?: string;
	opened: string;
	symbol?: string;
	price?: string;
	lots?: string;
	closed: string;
	closePrice?: string;
	levels?: string[];
	/** Commission, taxes and swap. */
	costs?: string[];
	profit: string;
}) => [
	ticket,
	type,
	opened,
	symbol,
	price,
	`${lots} ${closed}`,
	closePrice,
	lots,
	...levels,
	...costs,
	profit,
];

export const balanceRow = (
	id: string,
	time: string,
	comment: string,
	amount: string,
) => [id, "balance", time, comment, amount];

/** Two deposits and withdrawals, one dividend, two trades and one cancelled order. No real account. */
export const CLOSED_ROWS = [
	balanceRow("900001", "2026-09-01 07:00:00", "D-TEST-USD-1", "1 000.00"),
	orderRow({
		ticket: "500001",
		opened: "2026-09-01 08:00:00",
		closed: "2026-09-01 10:00:00",
		costs: ["-0.60", "-0.10", "-0.10"],
		profit: "12.40",
	}),
	orderRow({
		ticket: "500002",
		type: "sell",
		symbol: "XAUUSDm",
		price: "2 500.000",
		lots: "0.20",
		opened: "2026-09-02 08:00:00",
		closed: "2026-09-02 12:00:00",
		closePrice: "2 438.275",
		levels: ["2 510.000"],
		profit: "1 234.50",
	}),
	[
		"500003",
		"buy limit",
		"2026-09-02 09:00:00",
		"XAUUSDm",
		"2 400.000",
		"0.01 2026-09-02 09:30:00",
		"cancelled",
	],
	balanceRow("900002", "2026-09-02 21:00:05", "DIV-US500-77", "0.87"),
	balanceRow("900003", "2026-09-03 09:00:00", "W-TEST-USD-2", "-50.00"),
];
const OPEN_ROW = [
	"500004",
	"buy",
	"2026-09-03 08:00:00",
	"EURUSDm",
	"1.10000",
	"0.10",
	"1.10100",
	"10.00",
];

export function statementPages({
	closed = CLOSED_ROWS,
	profitAndLoss = "1 246.10",
	balance = "2 196.97",
	currency = "USD",
	period = "2026 Sep 01 - 2026 Sep 04, 22:00",
	title = TITLE,
} = {}): StatementText[][] {
	const top: Line[] = [
		[
			[20, "Account: 12345678"],
			[300, `Currency: ${currency}`],
		],
		[[20, "Period of statement:"]],
		[[20, period]],
		[[20, title]],
		cellsOf(["Ticket", "Type", "Open Time", "Item"]),
	];
	const bottom: Line[] = [
		cellsOf([profitAndLoss]),
		[[20, "Open Trades:"]],
		cellsOf(OPEN_ROW),
		[[20, "Working Orders:"]],
		[[20, "No transactions"]],
		[[20, "Summary:"]],
		[
			[20, "Closed Trade P/L:"],
			[200, profitAndLoss],
			[400, "Balance:"],
			[500, balance],
		],
	];
	// Exness prints a long table on more than one page.
	return [
		[...top, ...closed.slice(0, 3).map(cellsOf)],
		[...closed.slice(3).map(cellsOf), ...bottom],
	].map((lines) =>
		lines.flatMap((line, row) =>
			line.map(([x, text]) => ({ text, x, y: 560 - row * 18 })),
		),
	);
}

export const readStatement = (options?: Parameters<typeof statementPages>[0]) =>
	parseExnessStatement(statementPages(options));
