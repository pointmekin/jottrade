import { describe, expect, it } from "vitest";
import { bulkChoices, leftOutText } from "@/lib/csv-review";
import { matchFillSource } from "@/lib/csv-source";
import { OpeningQuestion } from "@/lib/fill-positions";
import { readIbkrFile } from "@/lib/ibkr-file";
import { IBKR_FORMAT } from "@/lib/ibkr-format";
import {
	type BrokerTrade,
	ImportAction,
	ImportKind,
	type ImportPreviewRow,
} from "@/lib/import-batch";
import { summarizeImport } from "@/lib/import-reconciliation";
import { recordAccountNet } from "@/lib/import-record";
import { ExecutionKind } from "@/lib/position";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { openJournal, SCOPE } from "./csv-fixture";
import {
	FIRST_FILLS,
	flexQuery,
	type InventedFill,
	NEXT_FILLS,
	OTHER_ROWS,
} from "./ibkr-fixture";

type Journal = ReturnType<typeof openJournal>;
function read(
	fills: InventedFill[],
	journal: Journal = openJournal(),
	format = IBKR_FORMAT,
) {
	const file = readIbkrFile(flexQuery(fills));
	if (!file || !("fills" in file)) throw Error("The file is not known.");
	return matchFillSource(
		SCOPE,
		{
			csv: file.fills.csv,
			headerRow: 1,
			format,
			platform: "ibkr",
		},
		journal.existing,
		journal.identities,
	);
}
const tradesOf = (rows: ImportPreviewRow[]) =>
	rows.map(({ record }) => record as BrokerTrade);
const only = (symbol: string, fills = FIRST_FILLS) =>
	fills.filter((fill) => fill.symbol === symbol);
const actions = (rows: ImportPreviewRow[]) => rows.map(({ action }) => action);

describe("the trades of a Flex Query", () => {
	it("makes one trade from the fills, in New York time and after costs", async () => {
		const { rows, format } = await read(only("BRVO"));
		expect(tradesOf(rows)).toEqual([
			expect.objectContaining({
				symbol: "BRVO",
				side: TradeSide.Long,
				status: TradeStatus.Closed,
				entryDate: "2026-04-13T14:00:00.000Z",
				exitDate: "2026-04-13T18:30:00.000Z",
				quantity: "10",
				entryPrice: "400",
				exitPrice: "395.5",
				fees: "2.1",
				netPnl: "-47.1",
				brokerSource: "csv:ibkr",
				brokerTicket: "201",
			}),
		]);
		expect(format.total).toEqual({ inFile: "-47.1", ofRows: "-47.1" });
	});

	it("keeps two equal fills of one order in one second, and the part that is closed", async () => {
		const { rows } = await read(only("ALFA"));
		const [trade] = tradesOf(rows);
		expect(trade).toMatchObject({
			status: TradeStatus.Open,
			quantity: "100",
			netPnl: null,
		});
		expect(trade.fills?.map(({ kind, quantity }) => [kind, quantity])).toEqual([
			[ExecutionKind.Entry, "50"],
			[ExecutionKind.Entry, "50"],
			[ExecutionKind.Exit, "40"],
		]);
		expect(recordAccountNet(trade)).toBe("199");
	});

	it("makes two positions from a fill that closes a long and opens a short", async () => {
		const { rows } = await read(only("CHRL"));
		const [long, short] = tradesOf(rows);
		expect(long).toMatchObject({
			side: TradeSide.Long,
			status: TradeStatus.Closed,
			quantity: "100",
			fees: "2",
			netPnl: "198",
		});
		expect(short).toMatchObject({
			side: TradeSide.Short,
			status: TradeStatus.Open,
			quantity: "50",
			entryPrice: "52",
			fees: "0.5",
			brokerTicket: "302",
		});
	});

	it("asks about the short when no column says that the fill opens it", async () => {
		const fills = only("CHRL").map((fill) => ({ ...fill, effect: "" }));
		const { rows } = await read(fills);
		expect(actions(rows)).toEqual([
			ImportAction.Insert,
			ImportAction.Ambiguous,
		]);
		expect(rows[1]).toMatchObject({
			question: OpeningQuestion.IsShort,
			record: { side: TradeSide.Short, quantity: "50" },
		});
	});

	it("warns when the broker knew a smaller size than the journal", async () => {
		const [buy, sale] = only("CHRL");
		const { rows } = await read([
			{ ...buy, size: 400 },
			sale,
			{ ...sale, id: "304" },
		]);
		expect(rows[0].hints).toEqual([
			expect.stringContaining("does not know the size"),
		]);
	});

	it("has the total of the file", async () => {
		const { rows, format } = await read(FIRST_FILLS);
		expect(format.total).toEqual({ inFile: "349.9", ofRows: "349.9" });
		expect(summarizeImport(rows).sourceNet).toBe("349.9");
	});

	it("gives the loss that the broker moved to a purchase to the trade that it opens", async () => {
		const [buy, sell] = only("BRVO");
		const next = [
			{ ...buy, id: "203", at: "20260415;100000", result: "47.1" },
			{ ...sell, id: "204", at: "20260416;100000", tax: "0", result: "-42.1" },
		];
		// Bought at 400, sold at 400.7, less 2 for the costs: 5. The broker writes 47.1 - 42.1.
		const { rows, format } = await read([buy, sell, ...next]);
		expect(tradesOf(rows).map(({ netPnl }) => netPnl)).toEqual(["-47.1", "5"]);
		expect(format.total).toEqual({ inFile: "-42.1", ofRows: "-42.1" });
		// The account counts it when the position closes, also from the next file.
		const journal = openJournal();
		const { rows: open } = await read([buy, sell, next[0]], journal);
		expect(recordAccountNet(open[1].record)).toBe("0");
		journal.apply(open);
		const [closed] = tradesOf((await read([next[1]], journal)).rows);
		expect(closed.netPnl).toBe("5");
	});

	it("never joins two trades that are close in time", async () => {
		const [buy, , sell] = [...only("ALFA")];
		const flat = { ...sell, size: -50, at: "20260413;093006" };
		const again = { ...buy, id: "111", at: "20260413;093007" };
		const { rows } = await read([buy, flat, again]);
		expect(tradesOf(rows).map(({ status }) => status)).toEqual([
			TradeStatus.Closed,
			TradeStatus.Open,
		]);
		const journal = openJournal();
		journal.apply(rows);
		expect(actions((await read([buy, flat, again], journal)).rows)).toEqual([
			ImportAction.Duplicate,
			ImportAction.Duplicate,
		]);
	});
});

describe("the next Flex Query", () => {
	async function importFirst() {
		const journal = openJournal();
		journal.apply((await read(FIRST_FILLS)).rows);
		return journal;
	}

	it("goes on with the open positions of the journal", async () => {
		const journal = await importFirst();
		const { rows, format } = await read(NEXT_FILLS, journal);
		expect(actions(rows)).toEqual([ImportAction.Correct, ImportAction.Correct]);
		const [alfa, chrl] = tradesOf(rows);
		expect(alfa).toMatchObject({
			status: TradeStatus.Closed,
			quantity: "100",
			fees: "2.2",
			netPnl: "797.8",
			brokerTicket: "101",
		});
		expect(chrl).toMatchObject({ side: TradeSide.Short, netPnl: "49" });
		expect(format.total).toEqual({ inFile: "647.8", ofRows: "647.8" });
	});

	it("has the same result when the files overlap", async () => {
		const journal = await importFirst();
		const { rows } = await read([...FIRST_FILLS, ...NEXT_FILLS], journal);
		expect(actions(rows)).toEqual([
			ImportAction.Correct,
			ImportAction.Duplicate,
			ImportAction.Duplicate,
			ImportAction.Correct,
		]);
		// This file starts in the middle of ALFA, after its two purchases.
		const middle = [...FIRST_FILLS.slice(2, 3), NEXT_FILLS[0]];
		const [alfa] = tradesOf((await read(middle, journal)).rows);
		expect(alfa).toMatchObject({ netPnl: "797.8", quantity: "100" });
		expect(alfa.fills).toHaveLength(4);
	});

	it("does not take a trade back when the older file comes again", async () => {
		const journal = await importFirst();
		journal.apply((await read(NEXT_FILLS, journal)).rows);
		expect(actions((await read(FIRST_FILLS, journal)).rows)).toEqual([
			ImportAction.Superseded,
			ImportAction.Duplicate,
			ImportAction.Duplicate,
			ImportAction.Superseded,
		]);
		expect(actions((await read(NEXT_FILLS, journal)).rows)).toEqual([
			ImportAction.Duplicate,
			ImportAction.Duplicate,
		]);
	});

	it("starts a new trade when the file shows that the old one ended between the files", async () => {
		const journal = await importFirst();
		const { rows } = await read(
			[{ ...NEXT_FILLS[0], effect: "O", result: "0" }],
			journal,
		);
		expect(actions(rows)).toEqual([ImportAction.Insert]);
		expect(rows[0].hints?.[0]).toContain("still open in your journal");
	});
});

describe("a sale without a purchase", () => {
	const [, , sale] = only("ALFA");

	it("is a question, and never a guess, when the file says that it closes", async () => {
		const { rows, format } = await read([sale]);
		const [row] = rows;
		expect(row).toMatchObject({
			action: ImportAction.Ambiguous,
			question: OpeningQuestion.Unopened,
			record: null,
		});
		expect(row.reason).toContain("Is the purchase in an older file?");
		expect(format.total).toEqual({ inFile: "199", ofRows: "0" });
		expect(bulkChoices([row, row], {}).map(({ label }) => label)).toEqual([
			"Leave out 2 rows",
		]);
	});

	it("asks for the whole position when only a part of its purchase is in the file", async () => {
		const { rows } = await read([only("ALFA")[0], { ...sale, size: -80 }]);
		expect(rows).toHaveLength(1);
		expect(rows[0].source.Fills).toBe("101 103");
	});

	it("can be a short when the file does not say it", async () => {
		const { rows } = await read([{ ...sale, effect: "", result: "0" }]);
		expect(rows[0]).toMatchObject({
			action: ImportAction.Ambiguous,
			question: OpeningQuestion.IsShort,
			record: { side: TradeSide.Short, status: TradeStatus.Open },
		});
	});

	it("is never a short when it has a realized result", async () => {
		const { rows } = await read([{ ...sale, effect: "" }]);
		expect(rows[0]).toMatchObject({
			action: ImportAction.Ambiguous,
			question: OpeningQuestion.Unopened,
			record: null,
		});
	});

	it("is a short without a question when the file says that it opens", async () => {
		const { rows } = await read([{ ...sale, effect: "O", result: "0" }]);
		expect(actions(rows)).toEqual([ImportAction.Insert]);
	});
});

describe("the rows that are not trades", () => {
	it("says that options, conversions and other currencies are left out", async () => {
		const { rows } = await read([...only("BRVO"), ...OTHER_ROWS]);
		expect(actions(rows)).toEqual([
			ImportAction.Insert,
			ImportAction.Exclude,
			ImportAction.Exclude,
			ImportAction.Exclude,
		]);
		expect(leftOutText(rows)).toBe(
			"Left out: 1 fill of an option, 1 currency conversion, 1 fill in another currency.",
		);
		expect(rows[1].reason).toContain("does not import options yet");
	});

	it("waits with all fills of a symbol when it cannot read one", async () => {
		const [buy, sell] = only("BRVO");
		const { rows } = await read([buy, { ...sell, price: "n/a" }]);
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({ action: ImportAction.Error, record: null });
		const cancel = { ...buy, id: "299", size: -10, cancels: "55" };
		const [row] = (await read([buy, sell, cancel])).rows;
		expect(row.issues[0].message).toContain("It cancels trade 55");
	});

	it("reads only one account of the file", async () => {
		const other = only("BRVO").map((fill) => ({
			...fill,
			id: `8${fill.id}`,
			account: "U0000002",
		}));
		const fills = [...only("BRVO"), ...other];
		await expect(read(fills)).rejects.toThrow("Account in the file");
		const { rows } = await read(fills, undefined, {
			...IBKR_FORMAT,
			account: "U0000002",
		});
		expect(rows.filter(({ record }) => record)).toHaveLength(1);
		expect(rows[0].record).toMatchObject({
			kind: ImportKind.Trades,
			brokerTicket: "8201",
		});
	});
});
