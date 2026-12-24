import { formatDistanceStrict } from "date-fns";
import type { Broker } from "./broker";

/** Why an open trade has no price or no floating result. */
export const PriceGap = {
	/** The last sync got no price from the broker. */
	NotReturned: "NOT_RETURNED",
	/** There is a price, but the data for a result is not complete. */
	NoResult: "NO_RESULT",
	/** The instrument is not quoted in the currency of the account. */
	OtherQuote: "OTHER_QUOTE",
	/** The currency of the account changed after the last sync. */
	OtherCurrency: "OTHER_CURRENCY",
	/** No sync has read a price for this trade, or the last one did not find the position. */
	NotRead: "NOT_READ",
	Manual: "MANUAL",
	FromFile: "FROM_FILE",
	Disconnected: "DISCONNECTED",
} as const;
export type PriceGap = (typeof PriceGap)[keyof typeof PriceGap];

/** The last price and result of one position. The floating result is in the account currency. */
export type PriceReading = {
	price: string | null;
	floatingResult: string | null;
	gap: PriceGap | null;
	/** The time of the price. For Exness it is the start of the one-minute candle. */
	readAt: Date;
};

export type OpenPositionPrice = {
	price: string | null;
	floatingResult: string | null;
	gap: PriceGap | null;
	readAt: string | null;
	broker: Broker | null;
	/** Null when no connection can sync this trade. */
	connectionId: number | null;
};

const FRESH_MS = 60_000;

/** "3 minutes old". Null for a price that is one minute old or less. */
export function describePriceAge(readAt: string, now: number): string | null {
	const time = Date.parse(readAt);
	if (now - time <= FRESH_MS) return null;
	return `${formatDistanceStrict(time, now, { roundingMethod: "floor" })} old`;
}
