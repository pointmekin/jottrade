import Decimal from "decimal.js";
import type { ReportRow } from "./mt5-tables";

/** A small file can unpack to more than the memory of the browser. */
const MAX_UNPACKED_BYTES = 200 * 1024 * 1024;
/** Excel has 16,384 columns. */
const MAX_COLUMN = 16_383;
const SHEET = /^xl\/worksheets\/[^/]+\.xml$/;
const STRINGS = "xl/sharedStrings.xml";
const UNREADABLE =
	"JotTrade cannot open this file. Make the report again, and import it without changes.";

/** MetaTrader writes UTF-16, also inside an Excel file. */
function decode(bytes: Uint8Array) {
	const [first, second] = bytes;
	if (first === 0xff && second === 0xfe)
		return new TextDecoder("utf-16le").decode(bytes);
	if (first === 0xfe && second === 0xff)
		return new TextDecoder("utf-16be").decode(bytes);
	return new TextDecoder().decode(bytes);
}

const plain = (text: string | null | undefined) =>
	(text ?? "").replaceAll(/\s+/g, " ").trim();

function readHtml(html: string): ReportRow[] {
	const page = new DOMParser().parseFromString(html, "text/html");
	return [...page.querySelectorAll("tr")].map((row) =>
		[...row.cells]
			// A closed position has a hidden cell with its comment, and no name of a column for it.
			.filter((cell) => !cell.classList.contains("hidden"))
			.map((cell) => plain(cell.textContent)),
	);
}

/** The place of "C12" in its row. The first one is 0. */
function columnOf(reference: string) {
	let place = 0;
	for (const letter of reference.replaceAll(/\d/g, ""))
		place = place * 26 + letter.charCodeAt(0) - 64;
	return place - 1;
}

function parseXml(bytes: Uint8Array) {
	const page = new DOMParser().parseFromString(
		decode(bytes),
		"application/xml",
	);
	if (page.querySelector("parsererror")) throw Error(UNREADABLE);
	return page;
}

const textOf = (node: Element) =>
	[...node.getElementsByTagName("t")].map((part) => part.textContent).join("");

/** Excel can save 4350.36 as 4350.3599999999997, and -0.07 as -7.0000000000000007E-2. */
const cellNumber = (text: string) =>
	/^-?\d+(?:\.\d+)?(?:E[+-]?\d+)?$/i.test(text) && /\.\d{12}|E/i.test(text)
		? new Decimal(text).toSignificantDigits(15).toFixed()
		: text;

function cellText(cell: Element, strings: string[]) {
	const value =
		cell.getElementsByTagName("v").item(0)?.textContent?.trim() ?? "";
	switch (cell.getAttribute("t")) {
		case "s":
			return plain(strings[Number(value)]);
		case "inlineStr":
			return plain(textOf(cell));
		case "str":
			return plain(value);
		default:
			return cellNumber(value);
	}
}

function readSheetRow(row: Element, strings: string[]) {
	const cells: ReportRow = [];
	// The file leaves out the empty cells.
	for (const cell of [...row.getElementsByTagName("c")]) {
		const place = columnOf(cell.getAttribute("r") ?? "");
		if (place < 0 || place > MAX_COLUMN) throw Error(UNREADABLE);
		while (cells.length < place) cells.push("");
		cells[place] = cellText(cell, strings);
	}
	return cells;
}

async function readExcel(bytes: Uint8Array) {
	const { unzipSync } = await import("fflate");
	let size = 0;
	const parts = unzipSync(bytes, {
		filter: ({ name, originalSize }) => {
			if (name !== STRINGS && !SHEET.test(name)) return false;
			size += originalSize;
			if (size > MAX_UNPACKED_BYTES)
				throw Error("This file is too large. Choose a shorter period.");
			return true;
		},
	});
	const sheet = Object.keys(parts)
		.filter((name) => SHEET.test(name))
		.sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
		.at(0);
	if (!sheet) throw Error(UNREADABLE);
	const strings = parts[STRINGS]
		? [...parseXml(parts[STRINGS]).getElementsByTagName("si")].map(textOf)
		: [];
	return [...parseXml(parts[sheet]).getElementsByTagName("row")].map((row) =>
		readSheetRow(row, strings),
	);
}

export const isReportFile = (name: string) => /\.(?:xlsx|html?)$/i.test(name);

/** The rows of a report as text, from an Excel or an HTML file. The file never leaves the browser. */
export async function readReportFile(file: Blob): Promise<ReportRow[]> {
	const bytes = new Uint8Array(await file.arrayBuffer());
	// An Excel file is a ZIP file, which starts with "PK".
	const isExcel = bytes[0] === 0x50 && bytes[1] === 0x4b;
	if (!isExcel) return readHtml(decode(bytes));
	try {
		return await readExcel(bytes);
	} catch (cause) {
		// fflate gives its errors a code.
		throw cause instanceof Error && !("code" in cause)
			? cause
			: Error(UNREADABLE);
	}
}
