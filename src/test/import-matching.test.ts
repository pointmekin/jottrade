import { describe, expect, it } from "vitest";
import {
	type BrokerTrade,
	ImportAction,
	ImportKind,
	type ImportPreviewRow,
} from "@/lib/import-batch";
import {
	type ExistingImportRecord,
	matchImportRows,
} from "@/lib/import-matching";
import { TradeSide, TradeStatus } from "@/lib/trade";

const trade = (values: Partial<BrokerTrade> = {}): BrokerTrade => ({
	kind: ImportKind.Trades,
	symbol: "EURUSD",
	side: TradeSide.Long,
	status: TradeStatus.Closed,
	entryDate: "2026-09-01T08:00:00.000Z",
	entryPrice: "1.1",
	quantity: "1",
	exitDate: "2026-09-01T10:00:00.000Z",
	exitPrice: "1.2",
	fees: "0",
	netPnl: "10",
	returnPercent: null,
	brokerSource: "exness",
	brokerTicket: "1",
	brokerProfit: "10",
	brokerCommission: "0",
	brokerSwap: "0",
	brokerCloseReason: "user",
	importHash: null,
	...values,
});
const sourceRow = (
	record: BrokerTrade,
	fingerprint: string,
	legacyHash = `legacy-${fingerprint}`,
): ImportPreviewRow => ({
	rowNumber: 2,
	source: {},
	issues: [],
	record,
	fingerprint,
	legacyHash,
	action: ImportAction.Insert,
	reason: "",
	candidates: [],
	occurrence: 0,
	targetId: null,
	expectedRevision: null,
});
const stored = (
	id: number,
	snapshot: BrokerTrade,
	importHash: string | null = `hash-${id}`,
	notes: string | null = null,
): ExistingImportRecord => ({
	id,
	revision: 0,
	snapshot,
	importHash,
	notes,
	reason: "Existing trade",
});

describe("matchImportRows", () => {
	it("reads each record a fixed number of times for any number of source rows", () => {
		const readsFor = (rowCount: number) => {
			let reads = 0;
			const counted = <T extends object>(value: T) =>
				new Proxy(value, {
					get(target, key, receiver) {
						reads += 1;
						return Reflect.get(target, key, receiver);
					},
				});
			const ids = Array.from({ length: 100 }, (_, index) => index);
			const existing = ids.map((id) =>
				counted(stored(id, trade({ brokerTicket: `stored-${id}` }))),
			);
			const identities = ids.map((id) =>
				counted({
					fingerprint: `stored-${id}`,
					occurrence: 0,
					recordId: id,
					state: "active",
				}),
			);
			const rows = Array.from({ length: rowCount }, (_, index) =>
				sourceRow(trade({ brokerTicket: `new-${index}` }), `new-${index}`),
			);
			const matched = matchImportRows(rows, existing, identities);
			expect(matched.every((row) => row.action === ImportAction.Insert)).toBe(
				true,
			);
			return reads;
		};

		expect(readsFor(200)).toBe(readsFor(1));
	});

	it("keeps the account order of candidates by hash, ticket, note and symbol", () => {
		const existing = [
			stored(9, trade({ brokerTicket: null })),
			stored(4, trade({ brokerTicket: null }), "hash-4", "Ticket: 1 | Reason"),
			stored(7, trade({ brokerTicket: "2" }), "legacy"),
			stored(2, trade({ symbol: "XAUUSD" })),
			stored(5, trade({ symbol: "eurusd", brokerTicket: null })),
			stored(6, trade(), null),
			stored(3, trade({ brokerTicket: "2" }), "legacy"),
		];

		const [row] = matchImportRows(
			[sourceRow(trade(), "new", "legacy")],
			existing,
			[],
		);

		expect(row.action).toBe(ImportAction.Ambiguous);
		expect(row.candidates.map((item) => item.id)).toEqual([9, 4, 7, 2, 3]);
	});
});
