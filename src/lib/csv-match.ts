import { minutesNear } from "./broker-match";
import { legacyEconomicFactsMatch } from "./import-adoption";
import {
	type BrokerTrade,
	ImportAction,
	ImportKind,
	type ImportPreviewRow,
} from "./import-batch";
import type { ExistingImportRecord, ImportIdentity } from "./import-matching";
import {
	IN_BIN_REASON,
	isFileSource,
	isPlatformSource,
	storedTicket,
} from "./import-record";
import { normalizeInstrumentSymbol } from "./instruments";
import {
	hasComparableNumbers,
	matchPosition,
	type StoredTrade,
} from "./position-match";
import { TradeStatus } from "./trade";
import {
	isCloseTrade,
	isEqualNumber,
	isOtherClose,
	isSameEntryPrice,
	isSameMarket,
	isSameOpening,
} from "./trade-likeness";

export const READ_BEFORE_REASON =
	"You imported this row before, and JotTrade read it in another way then. Update the recorded trade, or leave this row out.";

type Known = {
	/** The identity of the trade that JotTrade reads now. */
	identity: ImportIdentity | undefined;
	/** The trade that the same row of a file made before, also when it was read in another way. */
	earlier: { recordId: number | null; isUndone: boolean } | undefined;
	/** Another row of a file changed the trade after this one. */
	hasNewerRow: boolean;
};

const isTrade = (item: ExistingImportRecord): item is StoredTrade =>
	item.snapshot.kind === ImportKind.Trades;
const isOpen = (trade: BrokerTrade) => trade.status === TradeStatus.Open;

function add<Key, Value>(map: Map<Key, Value[]>, key: Key, value: Value) {
	const group = map.get(key);
	if (group) group.push(value);
	else map.set(key, [value]);
}

const target = (
	row: ImportPreviewRow,
	action: ImportAction,
	reason: string,
	item: StoredTrade,
): ImportPreviewRow => ({
	...row,
	action,
	reason,
	targetId: item.id,
	expectedRevision: item.revision,
	candidates: [item],
});

const ask = (
	row: ImportPreviewRow,
	reason: string,
	candidates: StoredTrade[],
): ImportPreviewRow => ({
	...row,
	action: ImportAction.Ambiguous,
	reason,
	candidates,
});

const recorded = (row: ImportPreviewRow, item: StoredTrade) =>
	target(
		row,
		ImportAction.Duplicate,
		item.isInBin ? IN_BIN_REASON : "Already in your journal.",
		item,
	);

/** The two trades opened as one: only the close can differ. */
const isSameEntry = (a: BrokerTrade, b: BrokerTrade) =>
	a.side === b.side &&
	normalizeInstrumentSymbol(a.symbol) === normalizeInstrumentSymbol(b.symbol) &&
	a.entryDate === b.entryDate &&
	isEqualNumber(a.entryPrice, b.entryPrice) &&
	isEqualNumber(a.quantity, b.quantity);

function storedTrades(existing: ExistingImportRecord[]) {
	const byId = new Map<number, StoredTrade>();
	const byTicket = new Map<string, StoredTrade[]>();
	const byMinute = new Map<number, StoredTrade[]>();
	for (const item of existing) {
		if (!isTrade(item)) continue;
		byId.set(item.id, item);
		const ticket = storedTicket(item.snapshot, item.notes);
		if (ticket) add(byTicket, ticket, item);
		add(byMinute, minutesNear(item.snapshot.entryDate)[1], item);
	}
	const likely = (record: BrokerTrade, isClaimed: (id: number) => boolean) => {
		const near = minutesNear(record.entryDate).flatMap(
			(minute) => byMinute.get(minute) ?? [],
		);
		const { brokerTicket: ticket } = record;
		const sameTicket = ticket ? (byTicket.get(ticket) ?? []) : [];
		return [
			...new Set([
				...sameTicket.filter(
					({ snapshot }) =>
						// The number can also be a count that starts again in each file.
						isSameMarket(record, snapshot) &&
						isSameEntryPrice(record, snapshot) &&
						// A position that closes in parts has one number, and each part is a trade.
						!(
							isSameOpening(record, snapshot) && isOtherClose(record, snapshot)
						),
				),
				...near.filter(({ snapshot }) => {
					const hasOtherTicket =
						ticket &&
						snapshot.brokerTicket &&
						hasComparableNumbers(record, snapshot) &&
						snapshot.brokerTicket !== ticket;
					return !hasOtherTicket && isCloseTrade(record, snapshot);
				}),
			]),
		].filter(({ id }) => !isClaimed(id));
	};
	const ofTicket = (ticket: string) => byTicket.get(ticket) ?? [];
	return { byId, likely, ofTicket };
}

/** What the account knows about each row. Equal rows of a file take the recorded ones in turn. */
function knownRows(rows: ImportPreviewRow[], identities: ImportIdentity[]) {
	const byTrade = new Map<string, ImportIdentity>();
	const byRow = new Map<string, Map<number | null, boolean>>();
	const latestRow = new Map<number, string | null>();
	for (const identity of identities) {
		byTrade.set(`${identity.fingerprint}:${identity.occurrence}`, identity);
		if (identity.state === "active" && identity.recordId !== null)
			latestRow.set(identity.recordId, identity.sourceFingerprint ?? null);
		if (!identity.sourceFingerprint) continue;
		const records = byRow.get(identity.sourceFingerprint) ?? new Map();
		records.set(identity.recordId, identity.state === "undone");
		byRow.set(identity.sourceFingerprint, records);
	}
	const seen = new Map<string, number>();
	const next = (key: string) => {
		const count = seen.get(key) ?? 0;
		seen.set(key, count + 1);
		return count;
	};
	return rows.map((row): Known & { occurrence: number } => {
		if (!row.fingerprint)
			return {
				identity: undefined,
				earlier: undefined,
				hasNewerRow: false,
				occurrence: 0,
			};
		const occurrence = next(row.fingerprint);
		const source = row.sourceFingerprint ?? "";
		// A trade that is still there comes before one that an undo removed.
		const earlier = [...(byRow.get(source) ?? [])].sort(
			([a], [b]) => Number(a === null) - Number(b === null),
		)[next(`row:${source}`)];
		const identity = byTrade.get(`${row.fingerprint}:${occurrence}`);
		const recordId = identity?.recordId ?? earlier?.[0] ?? -1;
		return {
			identity,
			earlier: earlier && { recordId: earlier[0], isUndone: earlier[1] },
			hasNewerRow:
				latestRow.has(recordId) && latestRow.get(recordId) !== source,
			occurrence,
		};
	});
}

function matchOpening(
	row: ImportPreviewRow,
	record: BrokerTrade,
	likely: StoredTrade[],
) {
	const same = likely.filter(({ snapshot }) => isSameEntry(record, snapshot));
	const open = same.filter(({ snapshot }) => isOpen(snapshot));
	const item = open.find(({ isInBin }) => !isInBin) ?? open.at(0);
	if (!item) return null;
	if (item.isInBin || isOpen(record)) return recorded(row, item);
	if (!isFileSource(item.snapshot.brokerSource)) return null;
	return target(
		row,
		ImportAction.Correct,
		"This trade was open in your journal, and this file closes it.",
		item,
	);
}

const GONE_REASON = "You removed this record from your journal.";

/** The same row of a file made this trade before. */
function matchEarlier(
	row: ImportPreviewRow,
	record: BrokerTrade,
	before: StoredTrade,
	hasNewerRow: boolean,
) {
	if (before.isInBin) return recorded(row, before);
	if (hasNewerRow)
		return target(
			row,
			ImportAction.Superseded,
			"Your journal has a newer version of this trade.",
			before,
		);
	return legacyEconomicFactsMatch(record, before.snapshot)
		? recorded(row, before)
		: ask(row, READ_BEFORE_REASON, [before]);
}

function matchNew(
	row: ImportPreviewRow,
	{ identity, earlier }: Pick<Known, "identity" | "earlier">,
	likely: StoredTrade[],
): ImportPreviewRow {
	// The plan can add a removed record again only when its reason says so.
	const removed = identity ? " You removed it before." : "";
	if (likely.length)
		return ask(
			row,
			likely.every(({ isInBin }) => isInBin)
				? `This looks like a trade that you deleted.${removed}`
				: `This looks like a trade that you already have.${removed}`,
			likely,
		);
	if (identity?.state === "undone")
		return {
			...row,
			action: ImportAction.Reimport,
			reason: "An undo removed this record. The import brings it back.",
		};
	if (identity || (earlier && !earlier.isUndone))
		return { ...row, action: ImportAction.Exclude, reason: GONE_REASON };
	return row;
}

function matchRow(
	row: ImportPreviewRow,
	record: BrokerTrade,
	{ identity, earlier, hasNewerRow }: Known,
	stored: ReturnType<typeof storedTrades>,
	isClaimed: (id: number) => boolean,
	isOnlyRow: boolean,
): ImportPreviewRow {
	const own = stored.byId.get(identity?.recordId ?? -1);
	if (
		own &&
		(identity?.state === "active" ||
			legacyEconomicFactsMatch(record, own.snapshot))
	)
		return recorded(row, own);
	const position =
		isOnlyRow && isPlatformSource(record.brokerSource) && record.brokerTicket
			? matchPosition(record, stored.ofTicket(record.brokerTicket))
			: null;
	if (position)
		return position.item.isInBin
			? recorded(row, position.item)
			: target(row, position.action, position.reason, position.item);
	const likely = stored.likely(record, isClaimed);
	const opened = matchOpening(row, record, likely);
	if (opened) return opened;
	const before = own ?? stored.byId.get(earlier?.recordId ?? -1);
	return before
		? matchEarlier(row, record, before, hasNewerRow)
		: matchNew(row, { identity, earlier }, likely);
}

const ticketOf = ({ record }: ImportPreviewRow) =>
	record?.kind === ImportKind.Trades ? record.brokerTicket : null;

function countOf(keys: (string | null)[]) {
	const count = new Map<string | null, number>();
	for (const key of keys) count.set(key, (count.get(key) ?? 0) + 1);
	return count;
}

/**
 * Decides what each row of a file with matched columns does to the journal. The two
 * identities come first: the trade that JotTrade reads, then the row of the file. A row that
 * only looks like a recorded trade waits for the trader, because a wrong guess counts it twice.
 */
export function matchFileRows(
	rows: ImportPreviewRow[],
	existing: ExistingImportRecord[],
	identities: ImportIdentity[],
): ImportPreviewRow[] {
	const stored = storedTrades(existing);
	const known = knownRows(rows, identities);
	const claimed = new Set<number>();
	for (const { identity, earlier } of known) {
		if (identity?.state === "active" && identity.recordId !== null)
			claimed.add(identity.recordId);
		else if (earlier?.recordId != null) claimed.add(earlier.recordId);
	}
	const count = countOf(rows.map(({ fingerprint }) => fingerprint));
	const tickets = countOf(rows.map(ticketOf));
	return rows.map((row, index) => {
		const { record } = row;
		if (record?.kind !== ImportKind.Trades) return row;
		const facts = known[index];
		const numbered = { ...row, occurrence: facts.occurrence };
		const ownIds = [facts.identity?.recordId, facts.earlier?.recordId];
		const matched = matchRow(
			numbered,
			record,
			facts,
			stored,
			(id) => claimed.has(id) && !ownIds.includes(id),
			tickets.get(ticketOf(row)) === 1,
		);
		if (matched.candidates.length === 1) claimed.add(matched.candidates[0].id);
		if (
			matched.action === ImportAction.Insert &&
			(count.get(row.fingerprint) ?? 0) > 1
		)
			return ask(
				matched,
				"This file has the same trade more than once. Add each one if they are different trades, or leave the copies out.",
				[],
			);
		return matched;
	});
}
