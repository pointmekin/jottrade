/** One broker record. For Exness it has the stop, target and close reason of the order that made it. */
export type LedgerDeal = {
	dealId: string;
	/** The deals that belong together: an Exness position, or a Binance symbol. */
	positionId: string | null;
	type: string;
	time: string;
	direction: string | null;
	symbol: string | null;
	volume: string | null;
	price: string | null;
	profit: string;
	commission: string | null;
	stopLoss: string | null;
	takeProfit: string | null;
	closeReason: string | null;
};

/** `storedAt` is the time of the sync that first read the deal. */
export type StoredDeal<T extends LedgerDeal = LedgerDeal> = T & {
	storedAt: number;
	isProcessed: boolean;
};

/** The entry of a position whose opening deal is older than the ledger. */
export type KnownEntry = { time: string; price: string };

export const BROKER_RECORD_COLUMN = "broker_record_id";
/** Names the broker of a synced row. A row without it is from Exness. */
export const BROKER_NAME_COLUMN = "broker_name";
/** The stop and the target when the position closed. An Exness file has them. */
export const LAST_STOP_COLUMN = "stop_loss";
export const LAST_TARGET_COLUMN = "take_profit";
export const OPENING_STOP_COLUMN = "opening_stop_loss";
export const OPENING_TARGET_COLUMN = "opening_take_profit";
