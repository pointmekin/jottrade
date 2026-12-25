import {
	type BrokerRecord,
	type BrokerTrade,
	ImportAction,
	ImportKind,
	type ImportPreviewRow,
} from "@/lib/import-batch";
import type { ImportIdentity } from "@/lib/import-matching";
import { BROKER_SYNC_SOURCES } from "@/lib/import-record";
import { TradeSide, TradeStatus } from "@/lib/trade";

const START = Date.UTC(2026, 0, 1);
const HOUR_MS = 60 * 60_000;
// Both sides of the one-minute, two-second and clock-minute limits.
const OFFSETS = [
	-60_001, -60_000, -2000, -1, 0, 1, 999, 2000, 2001, 30_000, 59_999, 60_000,
	60_001, 62_000, 119_999, 120_000, 120_001,
];
const FAR = [0, 0, 0, 0, 24 * HOUR_MS, 36 * HOUR_MS, 36 * HOUR_MS + 1];
const SYNCED = Object.values(BROKER_SYNC_SOURCES);

/** A repeatable generator (mulberry32), so a failed case fails again. */
export function seededRandom(seed: number) {
	let state = seed;
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
		mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
	};
}

/** Small accounts whose records often look the same, in one or two minutes. */
export function collidingCases(random: () => number) {
	const pick = <T>(items: T[]) => items[Math.floor(random() * items.length)];
	const many = <T>(max: number, make: (index: number) => T) =>
		Array.from({ length: Math.floor(random() * (max + 1)) }, (_, index) =>
			make(index),
		);
	const time = () => new Date(START + pick(OFFSETS) + pick(FAR)).toISOString();
	const fingerprint = () => `f${Math.floor(random() * 12)}`;

	function trade(brokerSource: string | null): BrokerTrade {
		const isOpen = random() < 0.25;
		return {
			kind: ImportKind.Trades,
			symbol: pick(["EURUSD", "EURUSDm", "XAUUSD"]),
			side: pick([TradeSide.Long, TradeSide.Long, TradeSide.Short]),
			status: isOpen ? TradeStatus.Open : TradeStatus.Closed,
			entryDate: time(),
			entryPrice: "1.1",
			quantity: pick(["0.1", "0.10", "0.2"]),
			exitDate: isOpen ? null : time(),
			exitPrice: isOpen ? null : "1.2",
			fees: "0",
			netPnl: isOpen ? null : pick(["5", "5.0", "6"]),
			returnPercent: null,
			brokerSource,
			brokerTicket: pick(["1", "1", "2", "3", null]),
			brokerProfit: null,
			brokerCommission: null,
			brokerSwap: null,
			brokerCloseReason: null,
			importHash: null,
		};
	}
	const adjustment = (brokerSource: string | null): BrokerRecord => ({
		kind: ImportKind.Adjustments,
		occurredAt: time(),
		amount: pick(["1", "1.00", "2"]),
		entryKind: "DEPOSIT",
		brokerSource,
		brokerAdjustment: null,
		importHash: null,
	});
	const record = (kind: ImportKind, sources: (string | null)[]) =>
		kind === ImportKind.Trades
			? trade(pick(sources))
			: adjustment(pick(sources));
	const row = (kind: ImportKind, index: number): ImportPreviewRow => ({
		rowNumber: index + 2,
		source: {},
		issues: [],
		record: random() < 0.03 ? null : record(kind, SYNCED),
		fingerprint: random() < 0.03 ? null : fingerprint(),
		legacyHash: null,
		action: ImportAction.Insert,
		reason: "",
		candidates: [],
		occurrence: 0,
		targetId: null,
		expectedRevision: null,
	});
	const identity = (): ImportIdentity => ({
		fingerprint: fingerprint(),
		occurrence: 0,
		recordId: null,
		state: pick(["active", "superseded", "undone"]),
	});

	return function nextCase() {
		const kind = random() < 0.85 ? ImportKind.Trades : ImportKind.Adjustments;
		const identities = many(3, identity);
		return {
			kind,
			rows: many(7, (index) => row(kind, index)),
			snapshots: many(9, () =>
				record(kind, [null, "exness", "exness", ...SYNCED]),
			),
			identities: [
				...new Map(identities.map((item) => [item.fingerprint, item])).values(),
			],
		};
	};
}
