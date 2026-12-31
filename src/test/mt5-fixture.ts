import { strToU8, zipSync } from "fflate";

/** Invented reports in the shape that MetaTrader 5 writes. No broker made them. */
type Position = {
	id: string;
	symbol: string;
	side: "buy" | "sell";
	volume: string;
	opened: string;
	price: string;
	stop?: string;
	target?: string;
	/** What the entry cost. */
	commission?: string;
	fee?: string;
	/** The close, of a part when `volume` is smaller than the volume of the position. */
	close?: {
		at: string;
		price: string;
		volume?: string;
		commission?: string;
		swap?: string;
		profit: string;
	};
};

export const FIRST_POSITIONS: Position[] = [
	{
		id: "50000001",
		symbol: "EURUSD",
		side: "buy",
		volume: "0.10",
		opened: "2026.04.13 09:00:00",
		price: "1.10000",
		stop: "1.09500",
		target: "1.11000",
		commission: "-0.35",
		close: {
			at: "2026.04.13 10:00:00",
			price: "1.10500",
			commission: "-0.35",
			profit: "50.00",
		},
	},
	{
		id: "50000002",
		symbol: "XAUUSD",
		side: "sell",
		volume: "0.04",
		opened: "2026.04.14 09:00:00",
		price: "2 400.00",
		commission: "-0.40",
		close: {
			at: "2026.04.14 10:00:00",
			price: "2 388.00",
			volume: "0.01",
			commission: "-0.10",
			swap: "-0.05",
			profit: "12.00",
		},
	},
	// Two equal positions in the same second.
	...["50000003", "50000004"].map((id) => ({
		id,
		symbol: "GBPUSD",
		side: "buy" as const,
		volume: "0.20",
		opened: "2026.04.15 09:00:00",
		price: "1.25000",
		close: {
			at: "2026.04.15 09:30:00",
			price: "1.24900",
			profit: "-20.00",
		},
	})),
	{
		id: "50000005",
		symbol: "USDJPY",
		side: "sell",
		volume: "0.50",
		opened: "2026.04.16 09:00:00",
		price: "150.000",
		commission: "-1.75",
		fee: "-0.25",
	},
];

/** The same account some days later: the two open positions are closed. */
export const NEXT_POSITIONS: Position[] = FIRST_POSITIONS.map((position) => {
	if (position.id === "50000002")
		return {
			...position,
			close: {
				at: "2026.04.20 10:00:00",
				price: "2 382.00",
				commission: "-0.40",
				swap: "-0.15",
				profit: "72.00",
			},
		};
	if (position.id === "50000005")
		return {
			...position,
			close: {
				at: "2026.04.21 10:00:00",
				price: "149.000",
				commission: "-1.75",
				swap: "0.30",
				profit: "335.57",
			},
		};
	return position;
});

export const ENGLISH = {
	title: "Trade History Report",
	account: "Account:",
	positions:
		"Time|Position|Symbol|Type|Volume|Price|S / L|T / P|Time|Price|Commission|Swap|Profit",
	orders:
		"Open Time|Order|Symbol|Type|Volume|Price|S / L|T / P|Time|State|Comment",
	deals:
		"Time|Deal|Symbol|Type|Direction|Volume|Price|Order|Commission|Fee|Swap|Profit|Balance|Comment",
	open: "Time|Position|Symbol|Type|Volume|Price|S / L|T / P|Market Price|Swap|Profit|Comment",
};
export type Labels = typeof ENGLISH;
export const SPANISH: Labels = {
	title: "Informe del historial",
	account: "Cuenta:",
	positions:
		"Fecha/Hora|Posición|Símbolo|Tipo|Volumen|Precio|S / L|T / P|Fecha/Hora|Precio|Comisión|Swap|Beneficio",
	orders:
		"Hora de apertura|Orden|Símbolo|Tipo|Volumen|Precio|S / L|T / P|Fecha/Hora|Estado|Comentario",
	deals:
		"Fecha/Hora|Transacción|Símbolo|Tipo|Dirección|Volumen|Precio|Orden|Comisión|Tarifa|Swap|Beneficio|Saldo|Comentario",
	open: "Fecha/Hora|Posición|Símbolo|Tipo|Volumen|Precio|S / L|T / P|Precio de mercado|Swap|Beneficio|Comentario",
};

const sum = (...amounts: (string | undefined)[]) =>
	amounts.reduce((total, amount) => total + Number(amount ?? 0), 0).toFixed(2);
const isOpen = ({ volume, close }: Position) =>
	!close || (close.volume !== undefined && close.volume !== volume);

function dealsOf(position: Position) {
	const { id, symbol, side, volume, opened, price, close } = position;
	const { commission = "0.00", fee = "0.00" } = position;
	const entry = [opened, `7${id}`, symbol, side, "in", volume, price, id];
	const deals = [[...entry, commission, fee, "0.00", "0.00", "10 000.00", ""]];
	if (close)
		deals.push([
			close.at,
			`8${id}`,
			symbol,
			side === "buy" ? "sell" : "buy",
			"out",
			close.volume ?? volume,
			close.price,
			`9${id}`,
			close.commission ?? "0.00",
			"0.00",
			close.swap ?? "0.00",
			close.profit,
			"10 000.00",
			"",
		]);
	return deals;
}

/** The rows of a report, as the terminal writes them. */
export function reportRows(
	positions: Position[] = FIRST_POSITIONS,
	labels: Labels = ENGLISH,
	currency = "USD",
): string[][] {
	const levels = ({ stop = "", target = "" }: Position) => [stop, target];
	const closed = positions.flatMap((position) => {
		const { id, symbol, side, volume, opened, price, close } = position;
		if (!close) return [];
		const size =
			close.volume === undefined ? volume : `${close.volume} / ${volume}`;
		return [
			[
				...[opened, id, symbol, side, size, price, ...levels(position)],
				...[close.at, close.price],
				sum(position.commission, position.fee, close.commission),
				close.swap ?? "0.00",
				close.profit,
			],
		];
	});
	const open = positions.filter(isOpen).map((position) => {
		const { id, symbol, side, volume, opened, price, close } = position;
		const rest = (Number(volume) - Number(close?.volume ?? 0)).toFixed(2);
		return [
			...[opened, id, symbol, side, rest, price, ...levels(position)],
			...[price, "-0.10", "3.25", ""],
		];
	});
	const orders = positions.map(({ id, symbol, side, volume, opened }) => [
		...[opened, id, symbol, side, `${volume} / ${volume}`, "market", "", ""],
		...[opened, "filled", ""],
	]);
	const deposit = [
		...["2026.04.01 08:00:00", "1", "", "balance", "", "", "", ""],
		...["0.00", "0.00", "0.00", "10 000.00", "10 000.00", "Deposit"],
	];
	return [
		[labels.title],
		["Name:", "Invented Trader"],
		[labels.account, `10000001 (${currency}, Invented-Server, real, Hedge)`],
		["Positions"],
		labels.positions.split("|"),
		...closed,
		["Orders"],
		labels.orders.split("|"),
		...orders,
		["Deals"],
		labels.deals.split("|"),
		deposit,
		...positions.flatMap(dealsOf),
		["", "", "", "", "", "", "", "", "-1.00", "0.00", "0.00", "50.00", "", ""],
		...(open.length
			? [["Open Positions"], labels.open.split("|"), ...open]
			: []),
		["Results"],
		["Balance:", "10 000.00"],
	];
}

const utf16 = (text: string) =>
	new Uint8Array([0xff, 0xfe, ...Buffer.from(text, "utf16le")]);
const escapeXml = (text: string) =>
	text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");

/** The terminal writes UTF-16, a hidden cell in each closed position, and spaces that do not break. */
export function htmlReport(rows = reportRows()) {
	const isPosition = (row: string[]) =>
		row.length === 13 && /^\d{4}\./.test(row[0]);
	const cells = (row: string[]) => {
		const shown = row.map(
			(cell) => `<td>${escapeXml(cell).replaceAll(" ", "&nbsp;")}</td>`,
		);
		if (isPosition(row)) shown.splice(4, 0, '<td class="hidden">x</td>');
		return shown.join("");
	};
	const lines = rows.map((row) => `<tr>${cells(row)}</tr>`).join("\n");
	return utf16(`<html><body><table>${lines}</table></body></html>`);
}

const NUMBER = /^-?[\d ]+(?:\.\d+)?$/;

/** An Excel file with its parts in UTF-16. It has numbers without the zeros at the end. */
export function excelReport(rows = reportRows()) {
	const strings: string[] = [];
	const cell = (text: string, reference: string) => {
		if (!text) return "";
		if (NUMBER.test(text))
			return `<c r="${reference}"><v>${Number(text.replaceAll(" ", ""))}</v></c>`;
		strings.push(`<si><t>${escapeXml(text)}</t></si>`);
		return `<c r="${reference}" t="s"><v>${strings.length - 1}</v></c>`;
	};
	const sheet = rows
		.map((row, y) => {
			const cells = row.map((text, x) =>
				cell(text, `${String.fromCodePoint(65 + x)}${y + 1}`),
			);
			return `<row r="${y + 1}">${cells.join("")}</row>`;
		})
		.join("");
	return zipSync({
		"[Content_Types].xml": strToU8("<Types/>"),
		"xl/sharedStrings.xml": utf16(`<sst>${strings.join("")}</sst>`),
		"xl/worksheets/sheet1.xml": utf16(
			`<worksheet><sheetData>${sheet}</sheetData></worksheet>`,
		),
	});
}
