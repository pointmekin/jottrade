// @vitest-environment jsdom
import { zipSync } from "fflate";
import Papa from "papaparse";
import { describe, expect, it } from "vitest";
import { readReport } from "@/lib/mt5-report";
import type { ReportRow } from "@/lib/mt5-tables";
import { readReportFile } from "@/lib/read-report-file";
import {
	ENGLISH,
	excelReport,
	htmlReport,
	reportRows,
	SPANISH,
} from "./mt5-fixture";

const fileOf = (bytes: Uint8Array | string) =>
	({
		arrayBuffer: async () =>
			new Uint8Array(
				typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes,
			).buffer,
	}) as Blob;
const read = async (bytes: Uint8Array | string) =>
	readReport(await readReportFile(fileOf(bytes)));
function reportOf(rows: ReportRow[]) {
	const file = readReport(rows);
	if (!("report" in file)) throw Error("The report is not known.");
	return file.report;
}
const recordsOf = (csv: string) =>
	Papa.parse<Record<string, string>>(csv, { header: true }).data;

describe("a history report of MetaTrader 5", () => {
	it("gives the same records from the HTML and the Excel file", async () => {
		const html = await read(htmlReport());
		expect(await read(excelReport())).toEqual(html);
		expect(html).toMatchObject({
			report: {
				server: "Invented-Server",
				currency: "USD",
				closedCount: 3,
				openCount: 2,
				otherDeals: 1,
				first: { symbol: "EURUSD", openedAt: "2026.04.13 09:00:00" },
			},
		});
	});

	it("joins a part that is closed with the rest that is open", () => {
		const records = recordsOf(reportOf(reportRows()).csv);
		const gold = records.filter(({ Position }) => Position === "50000002");
		expect(gold).toEqual([
			expect.objectContaining({
				Volume: "0.04",
				Status: "open",
				Closed: "",
				Profit: "",
				Commission: "-0.5",
				Swap: "-0.05",
				"Closed volume": "0.01",
				"Part close price": "2388",
				"Part profit": "12",
			}),
		]);
	});

	it("takes the entry costs of an open position from its deal, and no result that still moves", () => {
		const records = recordsOf(reportOf(reportRows()).csv);
		expect(
			records.find(({ Position }) => Position === "50000005"),
		).toMatchObject({ Commission: "-2", Swap: "0", Profit: "" });
	});

	it("ends with the total of the deals, without the deposit", () => {
		expect(recordsOf(reportOf(reportRows()).csv).at(-1)).toMatchObject({
			Position: "Deals",
			Commission: "-3.2",
			Swap: "-0.05",
			Profit: "22",
		});
	});

	it("knows a report in another language", () => {
		expect(reportOf(reportRows(undefined, SPANISH)).csv).toBe(
			reportOf(reportRows()).csv,
		);
	});

	it.each([
		[
			"a renamed column",
			{ positions: ENGLISH.positions.replace("Swap", "Rollover") },
		],
		["another column", { positions: `${ENGLISH.positions}|Strategy` }],
	])("leaves the matching to the trader after %s", (_, labels) => {
		const rows = reportRows(undefined, { ...ENGLISH, ...labels });
		const file = readReport(rows);
		expect(file).toMatchObject({
			note: expect.stringContaining("does not know the columns"),
		});
		expect("csvToMatch" in file && file.csvToMatch).toMatch(
			/^Time,Position,Symbol,Type/,
		);
	});

	it.each([
		[
			"a page without a table",
			"<html><body>Hello</body></html>",
			"not a history report",
		],
		[
			"a report of the tester",
			"<table><tr><td>Strategy Tester Report</td></tr></table>",
			"Strategy Tester",
		],
		[
			"a file that is not Excel",
			zipSync({ "a.txt": new Uint8Array(3) }),
			"cannot open this file",
		],
		[
			"a broken Excel file",
			new Uint8Array([0x50, 0x4b, 3, 4, 0]),
			"cannot open this file",
		],
	])("explains %s", async (_, bytes, message) => {
		await expect(read(bytes)).rejects.toThrow(message);
	});

	it("explains a report of the open positions, and a period without a trade", () => {
		const account =
			"Symbol|Position|Time|Type|Volume|Price|S / L|T / P|Market Price|Swap|Profit|Comment";
		expect(() =>
			readReport([
				account.split("|"),
				"EURUSD|1|2026.04.13 09:00:00|buy|0.1|1.1|1|1|1|0|0|0".split("|"),
			]),
		).toThrow("open positions only");
		expect(() => readReport(reportRows([]))).toThrow("choose a longer period");
	});

	it("says that it leaves out open positions with unknown columns", () => {
		const open = ENGLISH.open.replace("Market Price", "Last");
		expect(reportOf(reportRows(undefined, { ...ENGLISH, open }))).toMatchObject(
			{ hasUnknownTable: true, closedCount: 3, openCount: 1 },
		);
	});

	it("reads a number that Excel saved with a rounding rest", async () => {
		const rows = reportRows();
		const bytes = excelReport(rows);
		expect(bytes.length).toBeGreaterThan(0);
		const sheet =
			'<worksheet><sheetData><row r="1"><c r="B1"><v>-7.0000000000000007E-2</v></c><c r="C1"><v>4350.3599999999997</v></c><c r="D1" t="inlineStr"><is><t>a </t><t>b</t></is></c></row></sheetData></worksheet>';
		const file = zipSync({
			"xl/worksheets/sheet1.xml": new TextEncoder().encode(sheet),
		});
		expect(await readReportFile(fileOf(file))).toEqual([
			["", "-0.07", "4350.36", "a b"],
		]);
	});
});
