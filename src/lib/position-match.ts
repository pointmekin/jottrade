import Decimal from "decimal.js";
import { Broker } from "./broker";
import { type BrokerTrade, ImportAction } from "./import-batch";
import type { ExistingImportRecord } from "./import-matching";
import {
	BROKER_SYNC_SOURCES,
	EXNESS_CSV_SOURCE,
	isSyncSource,
	MT5_SOURCE,
} from "./import-record";
import { ExecutionKind } from "./position";
import { TradeStatus } from "./trade";
import {
	isEqualNumber,
	isSameEntryPrice,
	isSameMarket,
	isSameOpening,
} from "./trade-likeness";

export type StoredTrade = ExistingImportRecord & { snapshot: BrokerTrade };
export type PositionAnswer = {
	action: ImportAction;
	reason: string;
	item: StoredTrade;
};

const total = (sizes: string[]) =>
	sizes.reduce((sum, size) => sum.plus(size), new Decimal(0));

/** How much of the position was opened and closed. Both can only grow. */
function progressOf(trade: BrokerTrade) {
	const closed =
		trade.status === TradeStatus.Closed
			? new Decimal(trade.quantity)
			: total(
					(trade.fills ?? []).flatMap(({ kind, quantity }) =>
						kind === ExecutionKind.Exit ? [quantity] : [],
					),
				);
	return { opened: new Decimal(trade.quantity), closed };
}

/** The last recorded state of a position against the state in the file. */
function compareStates(
	record: BrokerTrade,
	item: StoredTrade,
): PositionAnswer | null {
	const { snapshot } = item;
	const inFile = progressOf(record);
	const stored = progressOf(snapshot);
	const isClosedInFile = record.status === TradeStatus.Closed;
	const isClosed = snapshot.status === TradeStatus.Closed;
	const isEqual =
		inFile.opened.eq(stored.opened) && inFile.closed.eq(stored.closed);
	if (isEqual) {
		const isSame =
			isEqualNumber(record.entryPrice, snapshot.entryPrice) &&
			(!isClosed ||
				isEqualNumber(record.netPnl ?? "0", snapshot.netPnl ?? "0"));
		return isSame
			? {
					action: ImportAction.Duplicate,
					reason: "Already in your journal.",
					item,
				}
			: null;
	}
	const isFileAhead =
		!isClosed &&
		inFile.opened.gte(stored.opened) &&
		inFile.closed.gte(stored.closed);
	if (isFileAhead)
		return {
			action: ImportAction.Correct,
			reason: isClosedInFile
				? "This trade was open in your journal, and this file closes it."
				: "This position changed after your last import, and it is still open.",
			item,
		};
	const isJournalAhead =
		!isClosedInFile &&
		stored.opened.gte(inFile.opened) &&
		stored.closed.gte(inFile.closed);
	return isJournalAhead
		? {
				action: ImportAction.Superseded,
				reason: "Your journal has a newer version of this trade.",
				item,
			}
		: null;
}

const POSITION_NUMBER_SOURCES: (string | null)[] = [
	MT5_SOURCE,
	EXNESS_CSV_SOURCE,
	BROKER_SYNC_SOURCES[Broker.Exness],
];
/** Exness runs on MetaTrader, so two numbers from these sources are two positions. */
export const hasComparableNumbers = (a: BrokerTrade, b: BrokerTrade) =>
	a.brokerSource === b.brokerSource ||
	(a.brokerSource === MT5_SOURCE &&
		POSITION_NUMBER_SOURCES.includes(b.brokerSource));

/**
 * MetaTrader 5 gives each position a number. In a file of single fills, it is the number of the fill
 * that opened the position. So the number, with the same market and opening, finds the position
 * again. Null leaves the row to the other rules.
 */
export function matchPosition(
	record: BrokerTrade,
	withTicket: StoredTrade[],
): PositionAnswer | null {
	const same = withTicket.filter(
		({ snapshot }) =>
			isSameMarket(record, snapshot) && isSameOpening(record, snapshot),
	);
	const recorded = (item: StoredTrade, reason: string) => ({
		action: ImportAction.Duplicate,
		reason,
		item,
	});
	const synced = same.find(({ snapshot }) =>
		isSyncSource(snapshot.brokerSource),
	);
	if (synced)
		return recorded(synced, "The sync with your broker has this trade.");
	const fromReport = same.filter(
		({ snapshot }) => snapshot.brokerSource === record.brokerSource,
	);
	if (fromReport.length)
		return fromReport.length === 1
			? compareStates(record, fromReport[0])
			: null;
	// An Exness file has one row for each part of a position that closed in parts.
	const parts = same.filter(
		({ snapshot }) =>
			snapshot.brokerSource === EXNESS_CSV_SOURCE &&
			isSameEntryPrice(record, snapshot),
	);
	const isWhole =
		record.status === TradeStatus.Closed &&
		total(parts.map(({ snapshot }) => snapshot.quantity)).eq(record.quantity);
	return isWhole ? recorded(parts[0], "Already in your journal.") : null;
}
