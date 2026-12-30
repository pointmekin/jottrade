import { describe, expect, it } from "vitest";
import {
	fileConflict,
	looksLikeFills,
	missingAnswers,
	readFileFacts,
} from "@/lib/csv-facts";
import {
	CostSign,
	DateOrder,
	DecimalSign,
	ResultBasis,
	RowKind,
	SideWord,
} from "@/lib/csv-format";
import { guessFormat } from "@/lib/csv-guess";
import {
	ImportAction,
	type ImportPreviewRow,
	LeftOut,
} from "@/lib/import-batch";
import { summarizeImport } from "@/lib/import-reconciliation";
import { TradeStatus } from "@/lib/trade";
import { COMMA_CSV, openTable, readFile, SEMICOLON_CSV } from "./csv-fixture";

const HEAD =
	"Symbol,Side,Qty,Open time,Entry price,Close time,Exit price,Net profit";
const trade = (row: ImportPreviewRow | undefined) => {
	if (row?.record?.kind !== "trades") throw Error("Not a trade.");
	return row.record;
};
const issuesOf = (rows: ImportPreviewRow[]) =>
	rows.flatMap((row) => row.issues.map(({ message }) => message));

describe("a file from any broker", () => {
	it("reads commas, and its total is the total of the file", async () => {
		const { rows } = await readFile(COMMA_CSV);
		expect(rows.map(({ action }) => action)).toEqual(["insert", "insert"]);
		expect(Number(summarizeImport(rows).sourceNet)).toBe(-160);
		expect(trade(rows[0]).brokerSource).toMatch(/^csv:[0-9a-f]{8}$/);
	});
	it("reads title rows, semicolons, decimal commas and the total at the end", async () => {
		const { rows, format } = await readFile(SEMICOLON_CSV);
		expect(format).toMatchObject({
			dateOrder: DateOrder.DayFirst,
			decimalSign: DecimalSign.Comma,
		});
		expect(rows.map(({ rowNumber }) => rowNumber)).toEqual([5, 6, 7]);
		expect(rows.at(-1)).toMatchObject({
			action: ImportAction.Exclude,
			leftOut: LeftOut.Total,
		});
		expect(trade(rows[0]).entryPrice).toBe("1.085");
		expect(trade(rows[1]).entryDate).toBe("2026-04-03T09:00:00.000Z");
		expect(Number(format.total?.inFile)).toBe(1000.25);
		expect(Number(format.total?.ofRows)).toBe(1000.25);
	});
	it("reads equal names of columns, and a date and a time in two columns", async () => {
		const { rows } = await readFile(
			[
				"Symbol,Type,Volume,Date,Time,Price,Date,Time,Price,Profit",
				"EURUSD,buy,0.10,2026-04-13,09:00,1.1000,2026-04-13,10:00,1.1050,50.00",
			].join("\n"),
		);
		expect(trade(rows[0])).toMatchObject({
			entryDate: "2026-04-13T09:00:00.000Z",
			exitDate: "2026-04-13T10:00:00.000Z",
		});
		expect(Number(trade(rows[0]).exitPrice)).toBeCloseTo(1.105);
	});
	it("names what is missing, and reads nothing", async () => {
		await expect(readFile("Symbol,Side,Price\nEURUSD,Buy,1.1")).rejects.toThrow(
			/Still needed: Opened, Size/,
		);
	});
	it("needs an answer for a date and a number that read in two ways", async () => {
		const csv = `${HEAD}\nXAUUSD,Buy,1,03/04/2026 09:00,"1,085",03/04/2026 10:00,"1,090",5`;
		await expect(readFile(csv)).rejects.toThrow(
			"Still needed: Order of the date, Decimal sign.",
		);
		const read = async (decimalSign: DecimalSign) =>
			trade(
				(await readFile(csv, { dateOrder: DateOrder.DayFirst, decimalSign }))
					.rows[0],
			).entryPrice;
		expect(await read(DecimalSign.Comma)).toBe("1.085");
		expect(await read(DecimalSign.Point)).toBe("1085");
	});
	it("refuses two orders in one file, and names both rows", async () => {
		const row = (date: string) =>
			`EURUSD,Buy,1,${date} 09:00,1.1,${date} 10:00,1.2,5`;
		await expect(
			readFile([HEAD, row("25/04/2026"), row("04/25/2026")].join("\n")),
		).rejects.toThrow(/row 2 .*25\/04\/2026.*row 3 .*04\/25\/2026/);
	});
	it("never fills in a side or a date", async () => {
		const { rows } = await readFile(
			[
				HEAD,
				"EURUSD,Sideways,1,2026-04-13 09:00,1.1,2026-04-13 10:00,1.2,5",
				"EURUSD,Buy,1,,1.1,2026-04-13 10:00,1.2,5",
				"EURUSD,,1,2026-04-13 09:00,1.1,2026-04-13 10:00,1.2,5",
			].join("\n"),
		);
		expect(rows.map(({ action }) => action)).toEqual(Array(3).fill("error"));
		expect(rows.every(({ record }) => record === null)).toBe(true);
		expect(issuesOf(rows)).toEqual([
			'JotTrade does not know if "Sideways" is long or short.',
			"A date is required. JotTrade never fills it in.",
			"A side is required.",
		]);
	});
	it("names a bad cell, but writes no amount in the message", async () => {
		const { rows } = await readFile(
			[
				HEAD,
				"EURUSD,Buy,1,2026-04-13 09:00,1.1x,2026-04-13 10:00,1.2,5",
				"EURUSD,Buy,1,2026-04-13 09:00,1.1,2026-04-13 10:00,1.2,50.00 pts",
			].join("\n"),
		);
		expect(issuesOf(rows)).toEqual([
			'"1.1x" is not a number.',
			"This is not a number.",
		]);
	});
	it("takes the word of the trader for a side", async () => {
		const { rows } = await readFile(
			`${HEAD}\nEURUSD,Verkauf,1,2026-04-13 09:00,1.1,2026-04-13 10:00,1.2,5`,
			{ sideWords: { verkauf: SideWord.Short } },
		);
		expect(trade(rows[0]).side).toBe("SHORT");
	});
	it("refuses a trade that closes before it opens", async () => {
		const { rows } = await readFile(
			`${HEAD}\nEURUSD,Buy,1,2026-04-13 09:00,1.1,2026-04-12 10:00,1.2,5`,
		);
		expect(rows[0].action).toBe(ImportAction.Error);
	});
	it("names a time that a clock change skipped or showed twice", async () => {
		const { rows } = await readFile(
			[
				HEAD,
				"EURUSD,Buy,1,2026-03-29 02:30,1.1,2026-03-29 10:00,1.2,5",
				"EURUSD,Buy,1,2026-10-25 02:30,1.1,2026-10-25 10:00,1.2,5",
			].join("\n"),
			{ timeZone: "Europe/Berlin" },
		);
		expect(issuesOf(rows)[0]).toMatch(/02:30 does not exist/);
		expect(rows[1].hints?.[0]).toMatch(/02:30 came twice/);
	});
	it("lists a cancelled order as left out", async () => {
		const { rows } = await readFile(
			[
				`${HEAD},Status`,
				"EURUSD,Buy,1,2026-04-13 09:00,1.1,,,,Cancelled",
				"EURUSD,Buy,1,2026-04-13 09:00,1.1,2026-04-13 10:00,1.2,5,Filled",
			].join("\n"),
		);
		expect(rows[0]).toMatchObject({
			action: ImportAction.Exclude,
			leftOut: LeftOut.Cancelled,
			issues: [],
		});
		expect(summarizeImport(rows)).toMatchObject({
			excluded: 0,
			unknownAmounts: 0,
		});
	});
	it("never drops the result of a closed trade without a word", async () => {
		const { rows } = await readFile(
			[
				`${HEAD},Status`,
				"EURUSD,Buy,1,2026-04-13 09:00,1.1,,,50,Closed",
				"EURUSD,Buy,1,2026-04-13 09:00,1.1,,,50,",
				"EURUSD,Buy,1,2026-04-13 09:00,1.1,,,50,Open",
				"EURUSD,Buy,1,2026-04-13 09:00,1.1,,,Open,",
			].join("\n"),
		);
		expect(rows[0].action).toBe(ImportAction.Error);
		expect(issuesOf(rows)[0]).toMatch(/A date is required/);
		expect(rows[1].hints?.[0]).toMatch(/a result and no close/);
		expect(rows[2].hints).toEqual([]);
		expect(rows[3]).toMatchObject({ issues: [], hints: [] });
		expect(trade(rows[3]).status).toBe(TradeStatus.Open);
	});
	it("reads a total in the column of the date", async () => {
		const { rows, format } = await readFile(
			[
				"Open time,Symbol,Side,Qty,Entry price,Close time,Exit price,Net profit",
				"2026-04-13 09:00,EURUSD,Buy,1,1.1,2026-04-13 10:00,1.2,100",
				"Total,,,,,,,100",
			].join("\n"),
		);
		expect(rows[1].leftOut).toBe(LeftOut.Total);
		expect(format.total).toEqual({ inFile: "100", ofRows: "100" });
	});
	it("says that single fills are fills, and does not read them as trades", async () => {
		const csv = "Symbol,Side,Qty,Time,Price\nEURUSD,Buy,1,2026-04-13 09:00,1.1";
		const { table } = openTable(csv);
		const format = guessFormat(table);
		expect(looksLikeFills(format)).toBe(true);
		expect(missingAnswers(format, readFileFacts(table, format))).toContain(
			"What one row is",
		);
		await expect(readFile(csv, { rowKind: RowKind.Fills })).rejects.toThrow(
			"What one row is",
		);
		const { rows } = await readFile(csv, { rowKind: RowKind.Trades });
		expect(trade(rows[0]).status).toBe(TradeStatus.Open);
	});
	it("keeps the result of the file, and takes the fees off when it must", async () => {
		const csv = [
			"Symbol,Side,Qty,Open time,Entry price,Close time,Exit price,P&L,Commission",
			"EURUSD,Buy,0.10,2026-04-13 09:00,1.1000,2026-04-13 10:00,1.1050,48.00,1.50",
		].join("\n");
		await expect(readFile(csv)).rejects.toThrow("before or after fees");
		const net = async (resultBasis: ResultBasis) =>
			Number(trade((await readFile(csv, { resultBasis })).rows[0]).netPnl);
		expect(await net(ResultBasis.AfterFees)).toBe(48);
		expect(await net(ResultBasis.BeforeFees)).toBe(46.5);
	});
	it("calculates the result when the file has none", async () => {
		const { rows } = await readFile(
			[
				"Symbol,Side,Qty,Open time,Entry price,Close time,Exit price,Commission",
				"EURUSD,Buy,0.10,2026-04-13 09:00,1.1000,2026-04-13 10:00,1.1050,-1.50",
			].join("\n"),
			{ feeSign: CostSign.Signed },
		);
		expect(Number(trade(rows[0]).netPnl)).toBeCloseTo(48.5);
		expect(trade(rows[0]).pnlCalculation).toBeTruthy();
	});
	it("refuses an amount in another currency", async () => {
		const { rows } = await readFile(
			`${HEAD}\nEURUSD,Buy,1,2026-04-13 09:00,1.1,2026-04-13 10:00,1.2,5.00 EUR`,
		);
		expect(issuesOf(rows)[0]).toMatch(/in EUR, and the account is in USD/);
	});
	it("mixes two decimal signs only with a refusal", () => {
		const { table } = openTable(
			`${HEAD}\nEURUSD,Buy,"1,5",2026-04-13 09:00,1.15,2026-04-13 10:00,1.2,5`,
		);
		expect(fileConflict(readFileFacts(table, guessFormat(table)))).toMatch(
			/two decimal signs/,
		);
	});
});
