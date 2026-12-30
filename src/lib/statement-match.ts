import Decimal from "decimal.js";
import { isLikelySame, isSameSymbol } from "./broker-match";
import {
	type BrokerAdjustment,
	type BrokerRecord,
	type BrokerTrade,
	ImportAction,
	ImportKind,
	type ImportPreviewRow,
} from "./import-batch";
import type { ExistingImportRecord, ImportIdentity } from "./import-matching";
import {
	IN_BIN_REASON,
	isFileSource,
	isSyncSource,
	recordNet,
	storedTicket,
} from "./import-record";
import { sumImportMoney } from "./import-values";

/** Exness books the dividends of one day in the same seconds. */
const SAME_MOMENT_MS = 5 * 60_000;
const CENT = 0.01;

/** Exness rounds the statement, so each stored part can be a cent away. */
const isSameMoney = (parts: ExistingImportRecord[], amount: string) =>
	new Decimal(sumImportMoney(parts.map((part) => recordNet(part.snapshot))))
		.minus(amount)
		.abs()
		.lte(parts.length * CENT);

const as = (
	row: ImportPreviewRow,
	action: ImportAction,
	reason: string,
	candidates: ExistingImportRecord[] = [],
): ImportPreviewRow => ({
	...row,
	action,
	reason,
	candidates,
	targetId: candidates.at(0)?.id ?? null,
	expectedRevision: candidates.at(0)?.revision ?? null,
});

const undecided = (
	row: ImportPreviewRow,
	reason: string,
	candidates: ExistingImportRecord[],
) => ({
	...as(row, ImportAction.Ambiguous, reason, candidates),
	targetId: null,
});

const recorded = (row: ImportPreviewRow, items: ExistingImportRecord[]) =>
	as(
		row,
		ImportAction.Duplicate,
		items.some(({ isInBin }) => isInBin)
			? IN_BIN_REASON
			: "Already in your journal.",
		items,
	);

/** A statement has one row for each position. A CSV and a sync have one for each partial close. */
function matchTicket(
	row: ImportPreviewRow,
	trade: BrokerTrade,
	legs: ExistingImportRecord[],
) {
	const quantity = sumImportMoney(
		legs.map(({ snapshot }) =>
			snapshot.kind === ImportKind.Trades ? snapshot.quantity : "0",
		),
	);
	if (
		new Decimal(quantity).eq(trade.quantity) &&
		isSameMoney(legs, trade.netPnl ?? "0")
	)
		return recorded(row, legs);
	if (legs.every(({ isInBin }) => isInBin)) return recorded(row, legs);
	const [only] = legs;
	if (
		legs.length === 1 &&
		!only.isGroupedLeg &&
		!isSyncSource(only.snapshot.brokerSource)
	)
		return as(
			row,
			ImportAction.Correct,
			"The statement has newer figures for this trade.",
			[only],
		);
	return undecided(
		row,
		legs.some(({ isInBin }) => isInBin)
			? "You deleted a part of this trade, and your journal has the rest."
			: "Your journal has a part of this trade, with other figures.",
		legs,
	);
}

const symbolOf = (record: BrokerAdjustment) =>
	record.brokerAdjustment?.symbol ?? "";

function matchEntry(
	row: ImportPreviewRow,
	entry: BrokerAdjustment,
	free: ExistingImportRecord[],
) {
	const near = free.filter(
		({ snapshot }) =>
			snapshot.kind === ImportKind.Adjustments &&
			snapshot.brokerSource !== null &&
			snapshot.entryKind === entry.entryKind &&
			isSameSymbol(symbolOf(snapshot), symbolOf(entry)) &&
			Math.abs(
				Date.parse(snapshot.occurredAt) - Date.parse(entry.occurredAt),
			) <= SAME_MOMENT_MS,
	);
	const same = near.find((item) => isSameMoney([item], entry.amount));
	if (same) return recorded(row, [same]);
	// An older adjustment CSV has one row for each position that got the dividend.
	if (near.length && isSameMoney(near, entry.amount))
		return recorded(row, near);
	if (near.length)
		return undecided(
			row,
			"Your journal has an entry from the same minute, with another amount.",
			near,
		);
	return null;
}

function matchIdentity(
	row: ImportPreviewRow,
	identity: ImportIdentity | undefined,
	deletedIds: Set<number>,
) {
	if (!identity) return null;
	if (identity.state === "undone")
		return as(
			row,
			ImportAction.Reimport,
			"An undo removed this record. The import brings it back.",
		);
	if (identity.recordId === null)
		return as(
			row,
			ImportAction.Exclude,
			"You removed this record from your journal.",
		);
	return {
		...as(
			row,
			identity.state === "superseded"
				? ImportAction.Superseded
				: ImportAction.Duplicate,
			deletedIds.has(identity.recordId)
				? IN_BIN_REASON
				: "Already in your journal.",
		),
		targetId: identity.recordId,
	};
}

const isGone = (identity: ImportIdentity) =>
	identity.state === "undone" || identity.recordId === null;

/**
 * Decides what each record of a statement does to the journal. The journal can
 * have the same event from an earlier statement, a CSV, a sync or the trader,
 * and a wrong guess counts it twice. So a record that only looks the same waits
 * for the trader.
 */
export function matchStatementRows(
	rows: ImportPreviewRow[],
	existing: ExistingImportRecord[],
	identities: ImportIdentity[],
): ImportPreviewRow[] {
	const identityOf = new Map(
		identities.map((item) => [item.fingerprint, item]),
	);
	const byTicket = new Map<string, ExistingImportRecord[]>();
	const deletedIds = new Set(
		existing.filter(({ isInBin }) => isInBin).map(({ id }) => id),
	);
	const byHand = existing
		// A trade from another file has no ticket of Exness, so it is compared as a trade that was typed.
		.filter(
			({ importHash, snapshot }) =>
				!importHash || isFileSource(snapshot.brokerSource),
		)
		.sort(
			(a, b) => Number(deletedIds.has(a.id)) - Number(deletedIds.has(b.id)),
		);
	const isKnown = (row: ImportPreviewRow) => {
		const identity = identityOf.get(row.fingerprint ?? "");
		return identity !== undefined && !isGone(identity);
	};
	const takenEntries = new Set(
		rows
			.filter((row) => row.record?.kind === ImportKind.Adjustments)
			.filter(isKnown)
			.map((row) => identityOf.get(row.fingerprint ?? "")?.recordId),
	);
	const takenByHand = new Set<ExistingImportRecord>();
	for (const item of existing) {
		if (item.snapshot.kind !== ImportKind.Trades) continue;
		const ticket = storedTicket(item.snapshot, item.notes);
		if (ticket) byTicket.set(ticket, [...(byTicket.get(ticket) ?? []), item]);
	}
	const entries = existing.filter(
		({ snapshot }) => snapshot.kind === ImportKind.Adjustments,
	);

	const matchRecorded = (row: ImportPreviewRow) => {
		const { record } = row;
		if (record?.kind === ImportKind.Trades) {
			const legs = byTicket.get(record.brokerTicket ?? "");
			return legs ? matchTicket(row, record, legs) : null;
		}
		if (!record) return null;
		const matched = matchEntry(
			row,
			record,
			entries.filter(({ id }) => !takenEntries.has(id)),
		);
		for (const { id } of matched?.candidates ?? []) takenEntries.add(id);
		return matched;
	};

	const matchByHand = (row: ImportPreviewRow, record: BrokerRecord) => {
		const likely = byHand.find(
			(item) => !takenByHand.has(item) && isLikelySame(record, item.snapshot),
		);
		if (!likely) return null;
		takenByHand.add(likely);
		return undecided(
			row,
			likely.isInBin
				? "This looks like a trade that you deleted."
				: "This looks like a record you added yourself.",
			[likely],
		);
	};

	return rows.map((row) => {
		const { record } = row;
		if (!record) return row;
		const known = matchIdentity(
			row,
			identityOf.get(row.fingerprint ?? ""),
			deletedIds,
		);
		if (known && isKnown(row)) return known;
		const matched = matchRecorded(row) ?? matchByHand(row, record);
		if (!matched) return known ?? row;
		// The plan can add a removed record again only when its reason says so.
		return known && matched.action === ImportAction.Ambiguous
			? { ...matched, reason: `${matched.reason} You removed it before.` }
			: matched;
	});
}
