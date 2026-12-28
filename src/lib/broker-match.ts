import { legacyEconomicFactsMatch } from "./import-adoption";
import {
	type BrokerAdjustment,
	type BrokerRecord,
	type BrokerTrade,
	ImportAction,
	ImportKind,
	type ImportPreviewRow,
} from "./import-batch";
import type { ExistingImportRecord, ImportIdentity } from "./import-matching";
import { IN_BIN_REASON, isSyncSource, removedTicketKey } from "./import-record";
import { subtractImportMoney } from "./import-values";
import { normalizeInstrumentSymbol } from "./instruments";
import { TradeStatus } from "./trade";

const MINUTE_MS = 60_000;
/** A manual deposit often has a date and no time, in the time zone of the user. */
const FUNDING_WINDOW_MS = 36 * 60 * MINUTE_MS;

const isNear = (a: string | null, b: string | null, tolerance: number) =>
	a !== null &&
	b !== null &&
	Math.abs(Date.parse(a) - Date.parse(b)) <= tolerance;
const entryMinute = (time: string) => Math.floor(Date.parse(time) / MINUTE_MS);
/** Two times that are one minute apart or less are in the same minute or in adjacent minutes. */
export const minutesNear = (time: string) => {
	const minute = entryMinute(time);
	return [minute - 1, minute, minute + 1];
};
const isEqual = (a: string | null, b: string | null) =>
	a !== null && b !== null && subtractImportMoney(a, b) === "0";

/** Exness adds a suffix to a symbol for some account types: XAUUSDm and XAUUSD. */
export function isSameSymbol(a: string, b: string) {
	const [first, second] = [a, b].map(normalizeInstrumentSymbol);
	return first.startsWith(second) || second.startsWith(first);
}

function isLikelyTrade(source: BrokerTrade, existing: BrokerTrade) {
	if (
		source.side !== existing.side ||
		!isSameSymbol(source.symbol, existing.symbol) ||
		!isEqual(source.quantity, existing.quantity) ||
		!isNear(source.entryDate, existing.entryDate, MINUTE_MS)
	)
		return false;
	return (
		existing.exitDate === null ||
		source.exitDate === null ||
		isNear(source.exitDate, existing.exitDate, MINUTE_MS)
	);
}

const isLikelyEntry = (source: BrokerAdjustment, existing: BrokerAdjustment) =>
	isEqual(source.amount, existing.amount) &&
	isNear(source.occurredAt, existing.occurredAt, FUNDING_WINDOW_MS);

/** A record from a CSV file or from the user that is probably the same event. */
export function isLikelySame(source: BrokerRecord, existing: BrokerRecord) {
	if (source.kind === ImportKind.Trades && existing.kind === ImportKind.Trades)
		return isLikelyTrade(source, existing);
	return (
		source.kind === ImportKind.Adjustments &&
		existing.kind === ImportKind.Adjustments &&
		isLikelyEntry(source, existing)
	);
}

/** The CSV has whole seconds and its own symbol suffix, so compare the rest. */
function isSameBrokerTrade(source: BrokerRecord, existing: BrokerRecord) {
	if (
		source.kind !== ImportKind.Trades ||
		existing.kind !== ImportKind.Trades ||
		source.brokerTicket !== existing.brokerTicket ||
		!isNear(source.entryDate, existing.entryDate, 2000) ||
		!isNear(source.exitDate, existing.exitDate, 2000)
	)
		return false;
	return legacyEconomicFactsMatch(
		{
			...source,
			symbol: existing.symbol,
			entryDate: existing.entryDate,
			exitDate: existing.exitDate,
		},
		existing,
	);
}

const REMOVED_REASON =
	"You removed this record or left it out of a review. Sync does not restore it.";

function recorded(
	row: ImportPreviewRow,
	identity: ImportIdentity,
): ImportPreviewRow {
	if (identity.state === "superseded")
		return {
			...row,
			action: ImportAction.Superseded,
			reason: "A newer version of this position is recorded.",
		};
	return {
		...row,
		action: ImportAction.Duplicate,
		reason:
			identity.state === "undone" || identity.recordId === null
				? REMOVED_REASON
				: "This broker record is already in the journal.",
		targetId: identity.recordId,
	};
}

const ticketOf = (record: BrokerRecord | null) =>
	record?.kind === ImportKind.Trades ? record.brokerTicket : null;

const isInBin = (item: ExistingImportRecord) => item.isInBin === true;

const isSyncedOpenTrade = ({ snapshot }: ExistingImportRecord) =>
	snapshot.kind === ImportKind.Trades &&
	isSyncSource(snapshot.brokerSource) &&
	snapshot.status === TradeStatus.Open;

function target(
	row: ImportPreviewRow,
	action: ImportAction,
	reason: string,
	candidate: ExistingImportRecord,
): ImportPreviewRow {
	return {
		...row,
		action,
		reason,
		targetId: candidate.id,
		expectedRevision: candidate.revision,
		candidates: [candidate],
	};
}

/** Finds the records that a synced row can match, without a look at every trade for every row. */
function nearbyRecords(records: ExistingImportRecord[]) {
	const byMinute = new Map<number, ExistingImportRecord[]>();
	for (const item of records) {
		if (item.snapshot.kind !== ImportKind.Trades) continue;
		for (const minute of minutesNear(item.snapshot.entryDate)) {
			const group = byMinute.get(minute);
			if (group) group.push(item);
			else byMinute.set(minute, [item]);
		}
	}
	return (source: BrokerRecord) =>
		source.kind === ImportKind.Trades
			? (byMinute.get(entryMinute(source.entryDate)) ?? [])
			: records;
}

/** Sends the rows of a position that the journal has as open to that trade. */
function openPositions(
	rows: ImportPreviewRow[],
	existing: ExistingImportRecord[],
) {
	const synced = existing.filter(isSyncedOpenTrade);
	const deletedTickets = new Set(
		synced.filter(isInBin).map((item) => ticketOf(item.snapshot)),
	);
	const openTrades = new Map(
		synced
			.filter((item) => !isInBin(item))
			.map((item) => [ticketOf(item.snapshot), item]),
	);
	// The open row of a position comes last. A partial close before it is a trade of its own.
	const lastOfTicket = new Map(rows.map((row) => [ticketOf(row.record), row]));
	return (row: ImportPreviewRow): ImportPreviewRow | undefined => {
		const ticket = ticketOf(row.record);
		if (!ticket) return;
		const openTrade = openTrades.get(ticket);
		// The deal waits, so the next sync after a restore brings the trade up to date.
		if (!openTrade && deletedTickets.has(ticket))
			return { ...row, action: ImportAction.Exclude, reason: IN_BIN_REASON };
		if (openTrade && lastOfTicket.get(ticket) === row)
			return target(
				row,
				ImportAction.Correct,
				"The broker changed or closed this open position.",
				openTrade,
			);
	};
}

function matchSame(row: ImportPreviewRow, same: ExistingImportRecord) {
	return isInBin(same)
		? target(row, ImportAction.Duplicate, IN_BIN_REASON, same)
		: target(
				row,
				ImportAction.Adopt,
				"A CSV import already recorded this trade.",
				same,
			);
}

const askAbout = (
	row: ImportPreviewRow,
	likely: ExistingImportRecord[],
): ImportPreviewRow => ({
	...row,
	action: ImportAction.Ambiguous,
	reason: likely.every(isInBin)
		? "This looks like a trade that you deleted. Exclude it if it is the same one, or insert it if it is different."
		: "This looks like a record you already have. Exclude it if it is the same one, or insert it if it is different.",
	candidates: likely,
});

/**
 * Decides what each synced row does to the journal. The deal ID identifies a
 * row, so a repeated sync changes nothing. A row that looks like a CSV or
 * manual record waits for the user, because a wrong guess counts it twice.
 */
export function matchBrokerRows(
	rows: ImportPreviewRow[],
	existing: ExistingImportRecord[],
	identities: ImportIdentity[],
): ImportPreviewRow[] {
	const byFingerprint = new Map(
		identities.map((item) => [item.fingerprint, item]),
	);
	const manual = existing.filter(
		({ snapshot }) => !isSyncSource(snapshot.brokerSource),
	);
	const nearby = nearbyRecords(manual);
	const matchOpenPosition = openPositions(rows, existing);
	const taken = new Set<number>();
	return rows.map((row) => {
		const { record } = row;
		if (!record || !row.fingerprint) return row;
		const identity =
			byFingerprint.get(row.fingerprint) ??
			byFingerprint.get(removedTicketKey(ticketOf(record) ?? ""));
		if (identity) return recorded(row, identity);
		const open = matchOpenPosition(row);
		if (open) return open;

		const likely = nearby(record).filter(
			(item) => !taken.has(item.id) && isLikelySame(record, item.snapshot),
		);
		const same = likely
			.filter((item) => isSameBrokerTrade(record, item.snapshot))
			.sort((a, b) => Number(isInBin(a)) - Number(isInBin(b)))
			.at(0);
		if (same) {
			taken.add(same.id);
			return matchSame(row, same);
		}
		if (likely.length) return askAbout(row, likely);
		return row;
	});
}
