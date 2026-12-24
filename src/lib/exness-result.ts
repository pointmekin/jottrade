import Decimal from "decimal.js";

/**
 * The floating P&L formula that Exness publishes, for an instrument that is
 * quoted in the account currency. Swap and commission are not in it.
 * https://www.exness-api.com/trading/guides/formulas-calculations.md
 */
export function exnessFloatingResult({
	direction,
	volume,
	openPrice,
	price,
	contractSize,
}: {
	direction: string;
	/** In lots. */
	volume: string;
	openPrice: string;
	/** The bid for a buy position, the ask for a sell position. */
	price: number;
	contractSize: string;
}): string {
	const move = new Decimal(price).minus(openPrice);
	return (direction === "buy" ? move : move.negated())
		.times(volume)
		.times(contractSize)
		.toFixed();
}
