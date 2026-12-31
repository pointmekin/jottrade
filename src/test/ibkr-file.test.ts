import { describe, expect, it } from "vitest";
import { readCsvRecords } from "@/lib/csv-table";
import { plainTime, readIbkrFile } from "@/lib/ibkr-file";
import { FIRST_FILLS, flexQuery, type InventedFill } from "./ibkr-fixture";

function fillsOf(csv: string) {
	const file = readIbkrFile(csv);
	if (!file || !("fills" in file)) throw Error("The file is not known.");
	return file.fills;
}
const idsOf = (csv: string) =>
	readCsvRecords(fillsOf(csv).csv)
		.slice(1)
		.map(([id]) => id);
const ALL = FIRST_FILLS.map(({ id }) => id);

describe("a Flex Query of Interactive Brokers", () => {
	it("gives one row for each fill, also for two equal fills of one order", () => {
		const fills = fillsOf(flexQuery(FIRST_FILLS));
		expect(fills).toMatchObject({
			fillCount: 7,
			symbolCount: 3,
			currencies: ["USD"],
			first: { symbol: "ALFA", at: "20260413 09:30:05" },
		});
		expect(idsOf(flexQuery(FIRST_FILLS))).toEqual(ALL);
	});

	it("does not count the rows of orders and closed lots, or a fill that is there twice", () => {
		const [first] = FIRST_FILLS;
		const more: InventedFill[] = [
			{ ...first, id: "", size: 100, level: "ORDER" },
			{ ...first, id: "", level: "CLOSED_LOT" },
			first,
		];
		expect(idsOf(flexQuery([...FIRST_FILLS, ...more]))).toEqual(ALL);
	});

	it("reads a file with several sections and the lines around them", () => {
		const trades = flexQuery(FIRST_FILLS).split("\n");
		const plain = [
			'"BOF","U0000001","Trades","1","20260401","20260430"',
			'"BOA","U0000001"',
			'"BOS","POST","Open Positions"',
			'"ClientAccountID","CurrencyPrimary","AssetClass","Symbol","Quantity"',
			'"U0000001","USD","STK","ALFA","60"',
			'"EOS","POST","1"',
			'"BOS","TRNT","Trades"',
			...trades,
			'"EOS","TRNT","7"',
			'"EOA","U0000001"',
			'"EOF","U0000001"',
		];
		expect(idsOf(plain.join("\n"))).toEqual(ALL);
		const coded = trades.map(
			(line, index) => `${index ? "DATA" : "HEADER"},TRNT,${line}`,
		);
		expect(idsOf(coded.join("\n"))).toEqual(ALL);
	});

	it("leaves out a cancelled fill with its cancellation, and keeps an equal one", () => {
		const [first] = FIRST_FILLS;
		const cancel = { ...first, id: "199", size: -50, cancels: "101" };
		expect(idsOf(flexQuery([...FIRST_FILLS, cancel]))).toEqual(ALL.slice(1));
		const older = { ...cancel, cancels: "55" };
		const [last] = readCsvRecords(
			fillsOf(flexQuery([...FIRST_FILLS, older])).csv,
		).slice(-1);
		expect([last[0], last.at(-1)]).toEqual(["199", "55"]);
	});

	it.each([
		["20260114;093000", "20260114 09:30:00"],
		["20260114093000", "20260114 09:30:00"],
		["2026-01-14;09:30:00", "2026-01-14 09:30:00"],
		["2026-01-14, 09:30:00", "2026-01-14 09:30:00"],
		["01/14/2026;093000", "01/14/2026 09:30:00"],
		["20260114;093000 EST", "20260114 09:30:00-05:00"],
		["20260714;093000 EDT", "20260714 09:30:00-04:00"],
	])("reads the time %s", (text, expected) => {
		expect(plainTime(text)).toBe(expected);
	});

	it("names the columns that are missing, and gives the table to match", () => {
		const file = readIbkrFile(
			flexQuery(FIRST_FILLS, ["FifoPnlRealized", "TradeID", "IBExecID"]),
		);
		if (!file || "fills" in file) throw Error("The file is not incomplete.");
		expect(file.note).toContain("does not have FifoPnlRealized, TradeID.");
		expect(readCsvRecords(file.csvToMatch)).toHaveLength(8);
	});

	it.each([
		[
			"a statement",
			"Statement,Header,Field Name,Field Value\nStatement,Data,Title,Activity Statement\nTrades,Header,DataDiscriminator,Asset Category\nTrades,Data,Order,Stocks",
			"This is a statement of Interactive Brokers.",
		],
		[
			"a query of positions",
			"ClientAccountID,CurrencyPrimary,AssetClass,Symbol\nU0000001,USD,STK,ALFA",
			"This file of Interactive Brokers has no trades.",
		],
		[
			"a query of orders",
			flexQuery([{ ...FIRST_FILLS[0], level: "ORDER" }]),
			"This Flex Query has no executions.",
		],
		["an empty period", flexQuery([]), "no trades in its period"],
	])("says what %s is", (_, csv, message) => {
		expect(() => readIbkrFile(csv)).toThrow(message);
	});

	it("leaves a file of another platform alone", () => {
		expect(readIbkrFile("Symbol,Side,Qty\nEURUSD,Buy,1")).toBeNull();
	});
});
