import { formatDistanceStrict } from "date-fns";
import type { Broker } from "./broker";

/** Why an open trade has no price or no floating result. The first three are stored by a sync. */
export const PriceGap = {
	/** The API of the broker has no price for a position. */
	Unsupported: "UNSUPPORTED",
	/** The broker left the value out of its answer. */
	NotReturned: "NOT_RETURNED",
	/** The value is not in the currency of the account. */
	OtherCurrency: "OTHER_CURRENCY",
	/** No sync has read a price for this trade, or the last one did not find the position. */
	NotRead: "NOT_READ",
	Manual: "MANUAL",
	FromFile: "FROM_FILE",
	Disconnected: "DISCONNECTED",
} as const;
export type PriceGap = (typeof PriceGap)[keyof typeof PriceGap];

/** What a broker said about one position. The floating result is in the account currency. */
export type PriceReading = {
	price: string | null;
	floatingResult: string | null;
	gap: PriceGap | null;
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
