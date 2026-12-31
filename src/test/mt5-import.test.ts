import { describe, expect, it } from "vitest";
import { Broker } from "@/lib/broker";
import { parseFileSource } from "@/lib/csv-source";
import {
	type BrokerTrade,
	ImportAction,
	type ImportPreviewRow,
} from "@/lib/import-batch";
import { summarizeImport } from "@/lib/import-reconciliation";
import {
	BROKER_SYNC_SOURCES,
	EXNESS_CSV_SOURCE,
	recordAccountNet,
} from "@/lib/import-record";
import { MT5_FORMAT } from "@/lib/mt5-format";
import { readReport } from "@/lib/mt5-report";
import { ExecutionKind } from "@/lib/position";
import { TradeStatus } from "@/lib/trade";
import { openJournal, SCOPE } from "./csv-fixture";
import { FIRST_POSITIONS, NEXT_POSITIONS, reportRows } from "./mt5-fixture";

function readPositions(positions = FIRST_POSITIONS, timeZone = "UTC") {
	const file = readReport(reportRows(positions));
	if (!("report" in file)) throw Error("The report is not known.");
	return parseFileSource(SCOPE, {
		csv: file.report.csv,
		headerRow: 1,
		format: { ...MT5_FORMAT, timeZone },
	});
}
const only = (id: string, positions = FIRST_POSITIONS) =>
	positions.filter((position) => position.id === id);
const actions = (rows: ImportPreviewRow[]) => rows.map(({ action }) => action);
const tradeOf = (rows: ImportPreviewRow[], ticket: string) => {
	const trade = rows
		.map(({ record }) => record as BrokerTrade)
		.find(({ brokerTicket }) => brokerTicket === ticket);
	if (!trade) throw Error("The trade is not in the rows.");
	return trade;
};

describe("the trades of a MetaTrader 5 report", () => {
	it("reads closed trades after costs, in the time zone of the server", async () => {
		const { rows, format } = await readPositions(
			FIRST_POSITIONS,
			"Europe/Athens",
		);
		expect(rows.flatMap(({ issues }) => issues)).toEqual([]);
		expect(format.total).toEqual({ inFile: "18.75", ofRows: "18.75" });
		expect(tradeOf(rows, "50000001")).toMatchObject({
			symbol: "EURUSD",
			status: TradeStatus.Closed,
			entryDate: "2026-04-13T06:00:00.000Z",
			exitDate: "2026-04-13T07:00:00.000Z",
			fees: "0.7",
			netPnl: "49.3",
			brokerSource: "csv:mt5",
		});
	});

	it("keeps a position that is partly closed as one open trade with its result until now", async () => {
		const { rows } = await readPositions();
		const gold = tradeOf(rows, "50000002");
		expect(gold).toMatchObject({
			status: TradeStatus.Open,
			quantity: "0.04",
			netPnl: null,
			fills: [
				{ kind: ExecutionKind.Entry, quantity: "0.04", realizedPnl: null },
				{
					kind: ExecutionKind.Exit,
					quantity: "0.01",
					price: "2388",
					fees: "0.55",
					realizedPnl: "11.45",
				},
			],
		});
		expect(recordAccountNet(gold)).toBe("11.45");
		// The entry costs of the position that is only open have no result yet.
		expect(summarizeImport(rows).sourceNet).toBe("20.75");
	});

	it("reports a total that is not the total of the deals", async () => {
		const file = readReport(reportRows());
		if (!("report" in file)) throw Error("The report is not known.");
		const { format } = await parseFileSource(SCOPE, {
			csv: file.report.csv.replace(",50,closed", ",60,closed"),
			headerRow: 1,
			format: { ...MT5_FORMAT, timeZone: "UTC" },
		});
		expect(format.total).toEqual({ inFile: "18.75", ofRows: "28.75" });
	});

	it("gives an issue for a part that it cannot read", async () => {
		const file = readReport(reportRows());
		if (!("report" in file)) throw Error("The report is not known.");
		const { rows } = await parseFileSource(SCOPE, {
			csv: file.report.csv.replace("open,0.01,", "open,0.09,"),
			headerRow: 1,
			format: { ...MT5_FORMAT, timeZone: "UTC" },
		});
		expect(actions(rows).filter((one) => one === ImportAction.Error)).toEqual([
			ImportAction.Error,
		]);
	});
});

describe("a MetaTrader 5 report in a journal with trades", () => {
	it("adds two equal positions without a question, and nothing the second time", async () => {
		const journal = openJournal();
		const { rows } = await readPositions();
		const first = journal.match(rows);
		expect(new Set(actions(first))).toEqual(new Set([ImportAction.Insert]));
		journal.apply(first);
		expect(journal.existing).toHaveLength(5);
		expect(new Set(actions(journal.match(rows)))).toEqual(
			new Set([ImportAction.Duplicate]),
		);
	});

	it("goes on with open positions in the next report, and never goes back", async () => {
		const journal = openJournal();
		const { rows } = await readPositions();
		journal.apply(journal.match(rows));
		const next = journal.match((await readPositions(NEXT_POSITIONS)).rows);
		expect(actions(next).sort()).toEqual([
			...[ImportAction.Correct, ImportAction.Correct],
			...Array(3).fill(ImportAction.Duplicate),
		]);
		journal.apply(next);
		expect(journal.existing).toHaveLength(5);
		expect(
			journal.existing.find(
				({ snapshot }) =>
					snapshot.kind === "trades" && snapshot.brokerTicket === "50000002",
			)?.snapshot,
		).toMatchObject({ status: TradeStatus.Closed, netPnl: "71.05", fills: [] });
		const older = journal.match(rows);
		expect(
			older.filter(({ action }) => action === ImportAction.Superseded),
		).toHaveLength(2);
	});

	it("updates a position of which more is closed, or more is opened", async () => {
		const journal = openJournal();
		const [gold] = only("50000002");
		journal.apply(journal.match((await readPositions([gold])).rows));
		const more = {
			...gold,
			close: { ...(gold.close ?? { at: "", price: "", profit: "" }) },
		};
		more.close.volume = "0.03";
		more.close.profit = "36.00";
		const [row] = journal.match((await readPositions([more])).rows);
		expect(row).toMatchObject({
			action: ImportAction.Correct,
			reason: expect.stringContaining("still open"),
		});
	});

	it("asks when a closed position has another result than before", async () => {
		const journal = openJournal();
		const [euro] = only("50000001");
		journal.apply(journal.match((await readPositions([euro])).rows));
		const other = {
			...euro,
			close: { at: "2026.04.13 10:00:00", price: "1.10500", profit: "44.00" },
		};
		const [row] = journal.match((await readPositions([other])).rows);
		expect(row.action).toBe(ImportAction.Ambiguous);
		expect(row.candidates).toHaveLength(1);
	});

	it.each([
		["a sync", BROKER_SYNC_SOURCES[Broker.Exness], "EURUSDm"],
		["an Exness file", EXNESS_CSV_SOURCE, "EURUSD"],
	])(
		"finds a trade that %s recorded by its number",
		async (_, source, symbol) => {
			const journal = openJournal();
			const { rows } = await readPositions(only("50000001"));
			journal.apply(rows);
			const [item] = journal.existing;
			journal.identities.length = 0;
			item.snapshot = {
				...(item.snapshot as BrokerTrade),
				brokerSource: source,
				symbol,
				netPnl: "49",
			};
			const [row] = journal.match(rows);
			expect(row).toMatchObject({
				action: ImportAction.Duplicate,
				targetId: item.id,
			});
		},
	);

	it("asks when an Exness file recorded only a part of the position", async () => {
		const journal = openJournal();
		const { rows } = await readPositions(only("50000001"));
		journal.apply(rows);
		const [item] = journal.existing;
		journal.identities.length = 0;
		item.snapshot = {
			...(item.snapshot as BrokerTrade),
			brokerSource: EXNESS_CSV_SOURCE,
			quantity: "0.04",
		};
		expect(journal.match(rows)[0].action).toBe(ImportAction.Ambiguous);
	});

	it("does not join a position of another number that opened at the same time", async () => {
		const journal = openJournal();
		journal.apply((await readPositions(only("50000003"))).rows);
		const [row] = journal.match((await readPositions(only("50000004"))).rows);
		expect(row.action).toBe(ImportAction.Insert);
	});

	it("adds an open position when a sync has an equal one with another number", async () => {
		const journal = openJournal();
		const { rows } = await readPositions(only("50000005"));
		journal.apply(rows);
		const [item] = journal.existing;
		journal.identities.length = 0;
		item.snapshot = {
			...(item.snapshot as BrokerTrade),
			brokerSource: BROKER_SYNC_SOURCES[Broker.Exness],
			brokerTicket: "50000099",
		};
		expect(journal.match(rows)[0].action).toBe(ImportAction.Insert);
	});

	it("does not add a position that is in Deleted trades", async () => {
		const journal = openJournal();
		const { rows } = await readPositions(only("50000005"));
		journal.apply(rows);
		journal.existing[0].isInBin = true;
		const next = await readPositions(only("50000005", NEXT_POSITIONS));
		expect(journal.match(next.rows)[0]).toMatchObject({
			action: ImportAction.Duplicate,
			reason: expect.stringContaining("deleted"),
		});
	});
});
