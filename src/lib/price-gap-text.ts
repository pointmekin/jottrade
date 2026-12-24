import { BROKER_INFO } from "./broker";
import { type OpenPositionPrice, PriceGap } from "./open-position";

/** Why an open trade has no price or no result. Null when it has both. */
export function describeGap(
	{ gap, broker }: Pick<OpenPositionPrice, "gap" | "broker">,
	symbol: string,
	currency: string,
): string | null {
	const name = broker ? BROKER_INFO[broker].name : "The broker";
	switch (gap) {
		case PriceGap.Manual:
			return "You logged this trade by hand, so it has no live price.";
		case PriceGap.FromFile:
			return "This trade came from a file, so it has no live price.";
		case PriceGap.Disconnected:
			return `${name} is not connected to this account, so this trade has no live price.`;
		case PriceGap.OtherQuote:
			return `${symbol} is not quoted in ${currency}, so JotTrade does not calculate a result.`;
		case PriceGap.OtherCurrency:
			return `The result is not in ${currency}, the currency of this account.`;
		case PriceGap.NotRead:
			return "The last sync has no price for this trade.";
		case PriceGap.NotReturned:
			return `The last sync could not get a price from ${name}.`;
		case PriceGap.NoResult:
			return `The last sync could not get the data for a result from ${name}.`;
		default:
			return null;
	}
}
