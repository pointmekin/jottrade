import { AccountEntryKind } from "./account-entry";
import type { ImportedAdjustment } from "./adjustment-import";
import { BROKER_INFO, Broker } from "./broker";
import { FilePlatform, PLATFORM_NAME } from "./csv-format";
import { priceReturnPercent } from "./finance";
import { sha256Hex } from "./hash";
import {
	type BrokerAdjustment,
	type BrokerRecord,
	type BrokerTrade,
	ImportKind,
} from "./import-batch";
import { type CsvRow, sumImportMoney } from "./import-values";
import { ExecutionKind } from "./position";
import { type Trade, TradeSide, TradeStatus } from "./trade";
import type { ImportedTrade } from "./trade-import";

/** A trade from an Exness file. */
export const EXNESS_CSV_SOURCE = "exness";
export const BROKER_SYNC_SOURCES: Record<Broker, string> = {
	[Broker.Exness]: "exness_api",
	[Broker.Binance]: "binance_api",
};
export const FILE_SOURCE_PREFIX = "csv:";
/** The source name of a set of columns. It does not change when the trader renames the matching. */
export const fileSourceName = (columnsHash: string) =>
	`${FILE_SOURCE_PREFIX}${columnsHash.slice(0, 8)}`;
export const platformSourceName = (platform: FilePlatform) =>
	`${FILE_SOURCE_PREFIX}${platform}`;
export const MT5_SOURCE = platformSourceName(FilePlatform.MetaTrader5);
/** A file of a platform numbers each position, and gives the result of each exit. */
export const PLATFORM_SOURCES =
	Object.values(FilePlatform).map(platformSourceName);
export const isPlatformSource = (source: string | null) =>
	source !== null && PLATFORM_SOURCES.includes(source);
/** True for a trade from a file with matched columns. */
export const isFileSource = (source: string | null) =>
	source?.startsWith(FILE_SOURCE_PREFIX) === true;
/** The broker that recorded a trade, by a sync or in its file. Undefined for a trade logged by hand. */
export const recordingBroker = (source: string | null) =>
	source === EXNESS_CSV_SOURCE
		? Broker.Exness
		: Object.values(Broker).find((one) => BROKER_SYNC_SOURCES[one] === source);
/** The name of what reported an imported trade, for a sentence. Undefined for a trade logged by hand. */
export function dataSourceOf({
	importHash,
	brokerSource = null,
}: Pick<Trade, "importHash" | "brokerSource">) {
	if (!importHash && !brokerSource) return undefined;
	const broker = recordingBroker(brokerSource);
	if (broker) return BROKER_INFO[broker].name;
	const platform = Object.values(FilePlatform).find(
		(one) => platformSourceName(one) === brokerSource,
	);
	if (platform) return PLATFORM_NAME[platform];
	return isFileSource(brokerSource) ? "your file" : "your broker";
}
/** True for a record that a sync made, not a CSV file or the user. */
export const isSyncSource = (source: string | null) =>
	source !== null && Object.values(BROKER_SYNC_SOURCES).includes(source);
function brokerSource(value: { brokerRecordId?: string; brokerName?: string }) {
	if (!value.brokerRecordId) return EXNESS_CSV_SOURCE;
	return value.brokerName === Broker.Binance
		? BROKER_SYNC_SOURCES[Broker.Binance]
		: BROKER_SYNC_SOURCES[Broker.Exness];
}

/** Without the word "removed": the plan offers a new import only for a record with that word. */
export const IN_BIN_REASON =
	"You deleted this trade, so it is not added again. For 30 days after the delete, you can restore it in Settings, Your data.";
/** Marks the ticket of a position that was open when it left the bin for good. */
export const removedTicketKey = (ticket: string) => `removed-ticket:${ticket}`;

const FUNDING_KINDS: Record<string, AccountEntryKind> = {
	Deposit: AccountEntryKind.Deposit,
	Withdrawal: AccountEntryKind.Withdrawal,
};

export function returnOf(
	side: TradeSide,
	entryPrice: string,
	exitPrice: string | null,
) {
	if (exitPrice === null) return null;
	const percent = priceReturnPercent(
		side,
		Number(entryPrice),
		Number(exitPrice),
	)?.toFixed(2);
	// The database has no -0.00, and an undo compares the stored text.
	return percent === "-0.00" ? "0.00" : (percent ?? null);
}
export function tradeBrokerRecord(value: ImportedTrade): BrokerTrade {
	const side = value.side === "buy" ? TradeSide.Long : TradeSide.Short;
	return {
		kind: ImportKind.Trades,
		symbol: value.symbol,
		side,
		status: value.exitDate ? TradeStatus.Closed : TradeStatus.Open,
		entryDate: value.entryDate,
		entryPrice: value.entryPrice,
		quantity: value.quantity,
		exitDate: value.exitDate ?? null,
		exitPrice: value.exitPrice ?? null,
		fees: value.fees,
		netPnl: value.netPnl ?? null,
		returnPercent: returnOf(side, value.entryPrice, value.exitPrice ?? null),
		brokerSource: brokerSource(value),
		brokerTicket: value.ticket,
		brokerProfit: value.profit ?? null,
		brokerCommission: value.commission,
		brokerSwap: value.swap,
		brokerCloseReason: value.closeReason,
		importHash: null,
	};
}
export function adjustmentBrokerRecord(
	value: ImportedAdjustment,
): BrokerAdjustment {
	return {
		kind: ImportKind.Adjustments,
		occurredAt: value.occurredAt,
		amount: value.amountDecimal,
		// Only a sync and a statement label a row as funding. The Type column of a CSV is buy or sell.
		entryKind:
			value.brokerRecordId || value.reference
				? (FUNDING_KINDS[value.type] ?? AccountEntryKind.Adjustment)
				: AccountEntryKind.Adjustment,
		brokerSource: brokerSource(value),
		brokerAdjustment: value,
		importHash: null,
	};
}
export function recordNet(record: BrokerRecord | null): string {
	if (!record) return "0";
	return record.kind === ImportKind.Trades
		? (record.netPnl ?? "0")
		: record.amount;
}
export function recordAccountNet(record: BrokerRecord | null): string {
	if (
		record?.kind === ImportKind.Trades &&
		record.status !== TradeStatus.Closed
	)
		// The part of an open position that is closed has a result now.
		return sumImportMoney(
			(record.fills ?? []).flatMap(({ kind, realizedPnl }) =>
				kind === ExecutionKind.Exit ? [realizedPnl ?? "0"] : [],
			),
		);
	return recordNet(record);
}
/** The broker deal ID identifies a synced row, so a changed detail never makes a second record. */
export function brokerRecordFingerprint(
	userId: string,
	portfolioId: number,
	record: BrokerRecord,
	brokerRecordId: string,
): Promise<string> {
	return sha256Hex(
		JSON.stringify([
			2,
			userId,
			portfolioId,
			record.brokerSource,
			record.kind,
			brokerRecordId,
		]),
	);
}
/**
 * The identity of a row as it is in a file, whatever JotTrade read from it. The order of
 * the columns does not count, because PostgreSQL does not keep the order of the keys.
 * A change to this list or to `recordFingerprint` needs a new version, and a repair of
 * `import_identities`: the outcomes of each import keep the row and the trade.
 */
export function rowFingerprint(
	userId: string,
	portfolioId: number,
	source: CsvRow,
): Promise<string> {
	const cells = Object.entries(source)
		.filter(([, value]) => value)
		.sort(([a], [b]) => (a < b ? -1 : 1));
	return sha256Hex(JSON.stringify([1, userId, portfolioId, "csv-row", cells]));
}
/** The identity of the record that JotTrade read. */
export async function recordFingerprint(
	userId: string,
	portfolioId: number,
	record: BrokerRecord,
): Promise<string> {
	// Without the format, so that a new column or a new name does not hide a trade that is already recorded.
	const origin = isFileSource(record.brokerSource) ? "csv" : EXNESS_CSV_SOURCE;
	const scope = [2, userId, portfolioId, origin, record.kind];
	if (record.kind === ImportKind.Trades)
		return sha256Hex(
			JSON.stringify([
				...scope,
				record.symbol,
				record.side,
				record.status,
				record.entryDate,
				record.entryPrice,
				record.quantity,
				record.exitDate,
				record.exitPrice,
				record.brokerTicket,
				record.brokerProfit,
				record.brokerCommission,
				record.brokerSwap,
				record.brokerCloseReason,
				...(record.fills?.length ? [record.fills] : []),
			]),
		);
	const value = record.brokerAdjustment;
	if (!value) throw Error("Adjustment metadata is unavailable.");
	return sha256Hex(
		JSON.stringify([
			...scope,
			value.symbol,
			value.type,
			value.lots,
			value.positionId,
			value.exDate,
			value.occurredAt,
			value.dividendRate,
			value.amountDecimal,
			...(value.reference ? [value.reference] : []),
		]),
	);
}
export async function legacyRecordHash(
	userId: string,
	record: BrokerRecord,
): Promise<string> {
	if (record.kind === ImportKind.Trades) {
		return sha256Hex(
			[
				userId,
				record.symbol,
				record.side,
				record.entryDate,
				record.exitDate ?? "",
				String(Number(record.entryPrice)),
				record.exitPrice ? String(Number(record.exitPrice)) : "",
				String(Number(record.quantity)),
			].join("|"),
		);
	}
	const value = record.brokerAdjustment;
	if (!value) throw Error("Adjustment metadata is unavailable.");
	return sha256Hex(
		[
			userId,
			value.symbol,
			value.type,
			value.lots,
			value.positionId,
			value.exDate,
			value.occurredAt,
			value.dividendRate,
			Number(value.amountDecimal).toFixed(2),
		].join("|"),
	);
}
/** The ticket of a stored trade. An older import kept it only in the notes. */
export const storedTicket = (trade: BrokerTrade, notes: string | null) =>
	trade.brokerTicket ??
	/^Ticket: ([^|]+) \|/.exec(notes ?? "")?.[1]?.trim() ??
	null;
export function isSamePosition(
	source: BrokerAdjustment,
	existing: BrokerRecord,
	notes: string | null,
): boolean {
	const position = source.brokerAdjustment?.positionId;
	return Boolean(
		position &&
			existing.kind === ImportKind.Adjustments &&
			(existing.brokerAdjustment?.positionId === position ||
				notes?.includes(`Position ${position} ·`)),
	);
}
