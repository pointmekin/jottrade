import { describe, expect, it } from "vitest";
import { matchBrokerRows } from "@/lib/broker-match";
import {
	type BrokerAdjustment,
	type BrokerTrade,
	ImportAction,
	ImportKind,
	type ImportPreviewRow,
} from "@/lib/import-batch";
import type { ExistingImportRecord } from "@/lib/import-matching";
import {
	BROKER_SYNC_SOURCES,
	IN_BIN_REASON,
	removedTicketKey,
} from "@/lib/import-record";
import { TradeSide, TradeStatus } from "@/lib/trade";

const trade = (values: Partial<BrokerTrade> = {}): BrokerTrade => ({
	kind: ImportKind.Trades,
	symbol: "EURUSDm",
	side: TradeSide.Long,
	status: TradeStatus.Closed,
	entryDate: "2026-10-01T10:00:00.400Z",
	entryPrice: "1.1",
	quantity: "0.1",
	exitDate: "2026-10-01T12:00:00.900Z",
	exitPrice: "1.105",
	fees: "0",
	netPnl: "50",
	returnPercent: null,
	brokerSource: BROKER_SYNC_SOURCES.EXNESS,
	brokerTicket: "500",
	brokerProfit: "50",
	brokerCommission: "0",
	brokerSwap: "0",
	brokerCloseReason: null,
	importHash: null,
	...values,
});
const deposit = (occurredAt: string, amount: string): BrokerAdjustment => ({
	kind: ImportKind.Adjustments,
	occurredAt,
	amount,
	entryKind: "DEPOSIT",
	brokerSource: null,
	brokerAdjustment: null,
	importHash: null,
});
const row = (
	record: ImportPreviewRow["record"],
	fingerprint = "new",
): ImportPreviewRow => ({
	rowNumber: 2,
	source: {},
	issues: [],
	record,
	fingerprint,
	legacyHash: null,
	action: ImportAction.Insert,
	reason: "",
	candidates: [],
	occurrence: 0,
	targetId: null,
	expectedRevision: null,
});
const saved = (
	id: number,
	snapshot: ExistingImportRecord["snapshot"],
): ExistingImportRecord => ({
	id,
	revision: 3,
	snapshot,
	reason: "",
	importHash: null,
	notes: null,
});
const match = (
	rows: ImportPreviewRow[],
	existing: ExistingImportRecord[],
	identities: Parameters<typeof matchBrokerRows>[2] = [],
) => matchBrokerRows(rows, existing, identities);

const csvTrade = trade({
	symbol: "EURUSD",
	entryDate: "2026-10-01T10:00:00.000Z",
	exitDate: "2026-10-01T12:00:00.000Z",
	brokerSource: "exness_csv",
});

describe("matching of synced rows with the journal", () => {
	it("inserts a new trade", () => {
		expect(match([row(trade())], [])[0].action).toBe(ImportAction.Insert);
	});

	it("does nothing with a deal it already recorded, also after the user deleted the trade", () => {
		const identity = { fingerprint: "new", occurrence: 0 };
		const [active] = match(
			[row(trade())],
			[],
			[{ ...identity, recordId: 5, state: "active" }],
		);
		const [removed] = match(
			[row(trade())],
			[],
			[{ ...identity, recordId: null, state: "active" }],
		);

		expect(active.action).toBe(ImportAction.Duplicate);
		expect(removed.action).toBe(ImportAction.Duplicate);
		expect(removed.reason).toContain("Sync does not restore it");
	});

	it("closes the open trade with the last row of its position and inserts the partial close", () => {
		const openTrade = saved(
			9,
			trade({ status: TradeStatus.Open, exitDate: null, quantity: "0.2" }),
		);
		const rows = [row(trade(), "partial"), row(trade(), "final")];

		const matched = match(rows, [openTrade]);

		expect(matched.map((item) => item.action)).toEqual([
			ImportAction.Insert,
			ImportAction.Correct,
		]);
		expect(matched[1]).toMatchObject({ targetId: 9, expectedRevision: 3 });
	});

	it("adopts the same trade from a CSV import, with whole seconds and no symbol suffix", () => {
		const [matched] = match([row(trade())], [saved(4, csvTrade)]);
		expect(matched).toMatchObject({ action: ImportAction.Adopt, targetId: 4 });
	});

	it("adopts one CSV record only once", () => {
		const matched = match(
			[row(trade(), "a"), row(trade(), "b")],
			[saved(4, csvTrade)],
		);
		expect(matched.map((item) => item.action)).toEqual([
			ImportAction.Adopt,
			ImportAction.Insert,
		]);
	});

	it("asks the user about a manual trade that looks the same", () => {
		const manual = trade({
			brokerSource: null,
			brokerTicket: null,
			symbol: "EURUSD",
			entryDate: "2026-10-01T10:00:30.000Z",
			netPnl: "49",
		});
		const [matched] = match([row(trade())], [saved(4, manual)]);
		expect(matched.action).toBe(ImportAction.Ambiguous);
		expect(matched.candidates.map((item) => item.id)).toEqual([4]);
	});

	it("asks about a deposit with the same amount on the same day, and not a week later", () => {
		const source = deposit("2026-10-02T15:00:00.000Z", "1000");
		const sameDay = saved(1, deposit("2026-10-02T00:00:00.000Z", "1000.00"));
		const later = saved(2, deposit("2026-10-09T00:00:00.000Z", "1000"));

		expect(match([row(source)], [sameDay])[0].action).toBe(
			ImportAction.Ambiguous,
		);
		expect(match([row(source)], [later])[0].action).toBe(ImportAction.Insert);
	});
});

describe("a broker row and a deleted trade", () => {
	const inBin = (id: number, values: Partial<BrokerTrade>) => ({
		...saved(id, trade(values)),
		isInBin: true,
	});
	const open = { status: TradeStatus.Open, exitDate: null, exitPrice: null };
	const csv = { brokerSource: "exness" };

	it("holds every row of an open position in the bin", () => {
		const rows = [row(trade(), "close"), row(trade(open), "open")];
		const result = matchBrokerRows(rows, [inBin(7, open)], []);
		expect(result.map(({ action }) => action)).toEqual([
			ImportAction.Exclude,
			ImportAction.Exclude,
		]);
		expect(result[0].reason).toBe(IN_BIN_REASON);
	});

	it("knows the same CSV trade in the bin, and never changes it", () => {
		const [result] = matchBrokerRows([row(trade())], [inBin(7, csv)], []);
		expect(result).toMatchObject({
			action: ImportAction.Duplicate,
			reason: IN_BIN_REASON,
			targetId: 7,
		});
	});

	it("prefers the same trade in the journal", () => {
		const existing = [inBin(7, csv), saved(8, trade(csv))];
		const [result] = matchBrokerRows([row(trade())], existing, []);
		expect(result).toMatchObject({ action: ImportAction.Adopt, targetId: 8 });
	});

	it("asks about a deleted trade that only looks the same", () => {
		const manual = { brokerSource: null, brokerTicket: null };
		const [result] = matchBrokerRows([row(trade())], [inBin(7, manual)], []);
		expect(result.action).toBe(ImportAction.Ambiguous);
		expect(result.reason).toContain("a trade that you deleted");
	});

	it("does not add a position that left the bin while it was open", () => {
		const [result] = matchBrokerRows(
			[row(trade())],
			[],
			[
				{
					fingerprint: removedTicketKey("500"),
					occurrence: 0,
					recordId: null,
					state: "undone",
				},
			],
		);
		expect(result.action).toBe(ImportAction.Duplicate);
	});
});
