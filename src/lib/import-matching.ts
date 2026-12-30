import { legacyEconomicFactsMatch } from "./import-adoption";
import {
	type BrokerRecord,
	ImportAction,
	type ImportCandidate,
	ImportKind,
	type ImportPreviewRow,
} from "./import-batch";
import {
	IN_BIN_REASON,
	isFileSource,
	isSamePosition,
	storedTicket,
} from "./import-record";
import { isCloseTrade } from "./trade-likeness";

export type ImportIdentity = {
	fingerprint: string;
	/** Only for a row of a file with matched columns. */
	sourceFingerprint?: string | null;
	occurrence: number;
	recordId: number | null;
	state: string;
};
export type ExistingImportRecord = ImportCandidate & {
	importHash: string | null;
	notes: string | null;
};
type Entry = { item: ExistingImportRecord; order: number };
type MatchIndex = ReturnType<typeof indexRecords>;

function addTo<K, V>(map: Map<K, V[]>, key: K, value: V) {
	const values = map.get(key);
	if (values) values.push(value);
	else map.set(key, [value]);
}
function indexAliases(identities: ImportIdentity[]) {
	const aliases = new Map<string, Map<number, ImportIdentity>>();
	for (const alias of identities) {
		const versions = aliases.get(alias.fingerprint) ?? new Map();
		if (!versions.has(alias.occurrence)) versions.set(alias.occurrence, alias);
		aliases.set(alias.fingerprint, versions);
	}
	return aliases;
}
/** One pass over the account, so that a source row does not read each record again. */
function indexRecords(
	existing: ExistingImportRecord[],
	identities: ImportIdentity[],
) {
	const byId = new Map<number | null, ExistingImportRecord>();
	const byHash = new Map<string | null, Entry[]>();
	const byTicket = new Map<string, Entry[]>();
	const bySymbol = new Map<string, Entry[]>();
	const adjustments: Entry[] = [];
	for (const [order, item] of existing.entries()) {
		const entry = { item, order };
		const { snapshot } = item;
		if (!byId.has(item.id)) byId.set(item.id, item);
		addTo(byHash, item.importHash, entry);
		if (!item.importHash) continue;
		if (snapshot.kind === ImportKind.Trades) {
			const ticket = storedTicket(snapshot, item.notes);
			if (ticket) addTo(byTicket, ticket, entry);
			// The number of a trade in another file is not a ticket of Exness.
			if (!ticket || isFileSource(snapshot.brokerSource))
				addTo(bySymbol, snapshot.symbol, entry);
		} else adjustments.push(entry);
	}
	return {
		byId,
		byHash,
		byTicket,
		bySymbol,
		adjustments,
		aliases: indexAliases(identities),
	};
}
function findCandidates(
	record: BrokerRecord,
	legacyHash: string | null,
	index: MatchIndex,
): ExistingImportRecord[] {
	const related =
		record.kind === ImportKind.Trades
			? [
					...(index.byTicket.get(record.brokerTicket ?? "") ?? []),
					...(index.bySymbol.get(record.symbol) ?? []).filter(({ item }) =>
						isCloseTrade(record, item.snapshot),
					),
				]
			: index.adjustments.filter(({ item }) =>
					isSamePosition(record, item.snapshot, item.notes),
				);
	const sameHash = legacyHash ? (index.byHash.get(legacyHash) ?? []) : [];
	return [...new Set([...sameHash, ...related])]
		.sort((a, b) => a.order - b.order)
		.map(({ item }) => item);
}
function recordedRow(
	row: ImportPreviewRow,
	alias: ImportIdentity,
	candidate: ExistingImportRecord | undefined,
): ImportPreviewRow {
	let action: ImportPreviewRow["action"] = ImportAction.Duplicate;
	let reason =
		"An identical broker version is already recorded in this account.";
	if (alias.state === "superseded") {
		action = ImportAction.Superseded;
		reason =
			"This older export version has been superseded. It will not roll the record back.";
	}
	if (candidate?.isInBin) reason = IN_BIN_REASON;
	if (alias.state === "undone" || alias.recordId === null) {
		action = ImportAction.Ambiguous;
		reason =
			"This version was removed. Choose reimport explicitly to restore it.";
	}
	return {
		...row,
		action,
		reason,
		occurrence: alias.occurrence,
		targetId: alias.recordId,
		expectedRevision: candidate?.revision ?? null,
		candidates: candidate ? [candidate] : [],
	};
}
function matchRow(
	row: ImportPreviewRow,
	index: MatchIndex,
	occurrence: number,
): ImportPreviewRow {
	if (!row.record || !row.fingerprint) return row;
	const versions = index.aliases.get(row.fingerprint);
	const alias = versions?.get(occurrence);
	if (alias) return recordedRow(row, alias, index.byId.get(alias.recordId));
	const legacy = index.byHash.get(row.legacyHash) ?? [];
	if (
		legacy.length === 1 &&
		legacyEconomicFactsMatch(row.record, legacy[0].item.snapshot)
	) {
		return {
			...row,
			action: legacy[0].item.isInBin
				? ImportAction.Duplicate
				: ImportAction.Adopt,
			reason: legacy[0].item.isInBin
				? IN_BIN_REASON
				: "An identical legacy import belongs to this account. Its ID, money and journal fields will be preserved.",
			targetId: legacy[0].item.id,
			expectedRevision: legacy[0].item.revision,
			candidates: [legacy[0].item],
		};
	}
	const candidates = findCandidates(row.record, row.legacyHash, index);
	if (candidates.length || versions)
		return {
			...row,
			action: ImportAction.Ambiguous,
			reason: candidates.some(({ isInBin }) => isInBin)
				? "This can be a trade that you deleted, or another execution of its position. Exclude it if it is the same trade."
				: "This may be a correction or another execution. Choose explicitly; ticket alone is not unique.",
			candidates,
			occurrence,
		};
	return { ...row, occurrence };
}
export function matchImportRows(
	rows: ImportPreviewRow[],
	existing: ExistingImportRecord[],
	identities: ImportIdentity[],
): ImportPreviewRow[] {
	const counts = new Map<string, number>();
	for (const row of rows)
		if (row.fingerprint)
			counts.set(row.fingerprint, (counts.get(row.fingerprint) ?? 0) + 1);
	const index = indexRecords(existing, identities);
	const occurrences = new Map<string, number>();
	return rows.map((row) => {
		const fingerprint = row.fingerprint ?? "";
		const occurrence = occurrences.get(fingerprint) ?? 0;
		occurrences.set(fingerprint, occurrence + 1);
		const matched = matchRow(row, index, occurrence);
		if (
			(counts.get(fingerprint) ?? 0) > 1 &&
			!index.aliases.get(fingerprint)?.has(occurrence)
		) {
			return {
				...matched,
				action: ImportAction.Ambiguous,
				reason:
					"Identical source records cannot be assumed one execution. Exclude a repeated CSV record or explicitly insert each distinct execution.",
			};
		}
		return matched;
	});
}
