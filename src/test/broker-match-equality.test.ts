import { describe, expect, it } from "vitest";
import { matchBrokerRows } from "@/lib/broker-match";
import { legacyEconomicFactsMatch } from "@/lib/import-adoption";
import {
	type BrokerRecord,
	ImportAction,
	ImportKind,
	type ImportPreviewRow,
} from "@/lib/import-batch";
import type {
	ExistingImportRecord,
	ImportIdentity,
} from "@/lib/import-matching";
import { isSyncSource } from "@/lib/import-record";
import { normalizeInstrumentSymbol } from "@/lib/instruments";
import { TradeStatus } from "@/lib/trade";
import { collidingCases, seededRandom } from "./broker-match-fixture";

const isNear = (a: string | null, b: string | null, tolerance: number) =>
	a !== null &&
	b !== null &&
	Math.abs(Date.parse(a) - Date.parse(b)) <= tolerance;

function isLikely(a: BrokerRecord, b: BrokerRecord) {
	if (a.kind === ImportKind.Adjustments)
		return (
			b.kind === ImportKind.Adjustments &&
			Number(a.amount) === Number(b.amount) &&
			isNear(a.occurredAt, b.occurredAt, 36 * 60 * 60_000)
		);
	if (b.kind === ImportKind.Adjustments) return false;
	const [first, second] = [a.symbol, b.symbol].map(normalizeInstrumentSymbol);
	return (
		a.side === b.side &&
		(first.startsWith(second) || second.startsWith(first)) &&
		Number(a.quantity) === Number(b.quantity) &&
		isNear(a.entryDate, b.entryDate, 60_000) &&
		(!a.exitDate || !b.exitDate || isNear(a.exitDate, b.exitDate, 60_000))
	);
}
const isAdoptable = (a: BrokerRecord, b: BrokerRecord) =>
	a.kind === ImportKind.Trades &&
	b.kind === ImportKind.Trades &&
	a.brokerTicket === b.brokerTicket &&
	isNear(a.entryDate, b.entryDate, 2000) &&
	isNear(a.exitDate, b.exitDate, 2000) &&
	legacyEconomicFactsMatch(
		{
			...a,
			symbol: b.symbol,
			entryDate: b.entryDate,
			exitDate: b.exitDate,
		},
		b,
	);
const ticketOf = (record: BrokerRecord | null) =>
	record?.kind === ImportKind.Trades ? record.brokerTicket : null;

/** The rule without an index: each row looks at every record of the account. */
function matchEveryPair(
	rows: ImportPreviewRow[],
	existing: ExistingImportRecord[],
	identities: ImportIdentity[],
) {
	const taken = new Set<number>();
	return rows.map(({ record, fingerprint }) => {
		if (!record || !fingerprint) return [ImportAction.Insert, null, []];
		const known = identities.find((item) => item.fingerprint === fingerprint);
		if (known?.state === "superseded")
			return [ImportAction.Superseded, null, []];
		if (known) return [ImportAction.Duplicate, known.recordId, []];
		const ticket = ticketOf(record);
		const isLast =
			rows.filter((row) => ticketOf(row.record) === ticket).at(-1)?.record ===
			record;
		const open = existing
			.filter(
				({ snapshot }) =>
					snapshot.kind === ImportKind.Trades &&
					isSyncSource(snapshot.brokerSource) &&
					snapshot.status === TradeStatus.Open &&
					snapshot.brokerTicket === ticket,
			)
			.at(-1);
		if (ticket && isLast && open)
			return [ImportAction.Correct, open.id, [open.id]];
		const likely = existing.filter(
			({ id, snapshot }) =>
				!isSyncSource(snapshot.brokerSource) &&
				!taken.has(id) &&
				isLikely(record, snapshot),
		);
		const same = likely.find(({ snapshot }) => isAdoptable(record, snapshot));
		if (same) {
			taken.add(same.id);
			return [ImportAction.Adopt, same.id, [same.id]];
		}
		return [
			likely.length ? ImportAction.Ambiguous : ImportAction.Insert,
			null,
			likely.map((item) => item.id),
		];
	});
}

const saved = (snapshot: BrokerRecord, id: number): ExistingImportRecord => ({
	id,
	revision: id,
	snapshot,
	reason: "",
	importHash: null,
	notes: null,
});

describe("matching by entry minute", () => {
	it("gives the same answer as a look at every pair of a row and a record", () => {
		const nextCase = collidingCases(seededRandom(20_261_225));
		const actions = new Set<ImportAction>();
		for (let index = 0; index < 5000; index++) {
			const { rows, snapshots, identities } = nextCase();
			const existing = snapshots.map(saved);
			const matched = matchBrokerRows(rows, existing, identities);
			for (const row of matched) actions.add(row.action);
			expect(
				matched.map((row) => [
					row.action,
					row.targetId,
					row.candidates.map((item) => item.id),
				]),
				`case ${index}`,
			).toEqual(matchEveryPair(rows, existing, identities));
		}
		expect([...actions].sort()).toEqual(
			[
				ImportAction.Adopt,
				ImportAction.Ambiguous,
				ImportAction.Correct,
				ImportAction.Duplicate,
				ImportAction.Insert,
				ImportAction.Superseded,
			].sort(),
		);
	});

	it("compares a row only with the trades of its minutes", () => {
		const nextCase = collidingCases(seededRandom(1));
		let base = nextCase();
		while (!base.snapshots.length || base.kind !== ImportKind.Trades)
			base = nextCase();
		const [snapshot] = base.snapshots;
		if (snapshot.kind !== ImportKind.Trades) throw new Error("Not a trade");
		let comparisons = 0;
		const at = (minute: number) =>
			new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString();
		const existing = Array.from({ length: 1000 }, (_, index) =>
			saved(
				{
					...snapshot,
					brokerSource: null,
					entryDate: at(index * 10),
					get side() {
						comparisons++;
						return snapshot.side;
					},
				},
				index + 1,
			),
		);
		const rows = Array.from(
			{ length: 100 },
			(_, index): ImportPreviewRow => ({
				rowNumber: index + 2,
				source: {},
				issues: [],
				record: {
					...snapshot,
					brokerSource: "exness_api",
					brokerTicket: `new-${index}`,
					entryDate: at(index * 10),
				},
				fingerprint: `new-${index}`,
				legacyHash: null,
				action: ImportAction.Insert,
				reason: "",
				candidates: [],
				occurrence: 0,
				targetId: null,
				expectedRevision: null,
			}),
		);

		const matched = matchBrokerRows(rows, existing, []);

		expect(matched.every((row) => row.candidates.length === 1)).toBe(true);
		expect(comparisons).toBe(rows.length);
	});
});
