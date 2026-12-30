import Decimal from "decimal.js";
import { isSameSymbol } from "./broker-match";
import {
	type BrokerRecord,
	type BrokerTrade,
	ImportKind,
} from "./import-batch";
import { TradeStatus } from "./trade";

/** Platforms round a time to the minute. */
const NEAR_MS = 60_000;
/** 0.01 %: one pip of EURUSD. Platforms round a price in different ways. */
const NEAR_PRICE = "0.0001";

const isNear = (a: string, b: string) =>
	Math.abs(Date.parse(a) - Date.parse(b)) <= NEAR_MS;
export const isEqualNumber = (a: string, b: string) => new Decimal(a).eq(b);

const isOpen = (trade: BrokerTrade) => trade.status === TradeStatus.Open;
export const isSameMarket = (a: BrokerTrade, b: BrokerTrade) =>
	a.side === b.side && isSameSymbol(a.symbol, b.symbol);
export const isSameEntryPrice = (a: BrokerTrade, b: BrokerTrade) =>
	new Decimal(a.entryPrice)
		.minus(b.entryPrice)
		.abs()
		.lte(new Decimal(b.entryPrice).abs().times(NEAR_PRICE));
export const isSameOpening = (a: BrokerTrade, b: BrokerTrade) =>
	isNear(a.entryDate, b.entryDate);
/** Two closes at different times are two closes, also of one position. */
export const isOtherClose = (a: BrokerTrade, b: BrokerTrade) =>
	a.exitDate !== null && b.exitDate !== null && !isNear(a.exitDate, b.exitDate);

/**
 * The rule for trades without a common ticket: the same symbol, side and size, with a time
 * and a price that are close. A trade that is open can lose a part of its size, so then the size
 * does not decide. A close trade is a question for the trader, never a match.
 */
export function isCloseTrade(source: BrokerRecord, stored: BrokerRecord) {
	return (
		source.kind === ImportKind.Trades &&
		stored.kind === ImportKind.Trades &&
		isSameMarket(source, stored) &&
		isSameOpening(source, stored) &&
		!isOtherClose(source, stored) &&
		isSameEntryPrice(source, stored) &&
		(isOpen(source) ||
			isOpen(stored) ||
			isEqualNumber(source.quantity, stored.quantity))
	);
}
