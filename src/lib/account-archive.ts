import { plural } from "./risk-rule-format";
import { TRADE_SIDE_LABEL, type TradeSide } from "./trade";

/** The account that takes over when this one goes, as `archiveAccount` chooses it. Undefined when this is the last one. */
export const nextDefault = <T extends { id: number; isSample: boolean }>(
	accountsInUse: T[],
	leavingId: number,
) =>
	accountsInUse
		.filter(({ id, isSample }) => !isSample && id !== leavingId)
		.sort((a, b) => a.id - b.id)
		.at(0);

const MAX_NAMES = 5;

/** "2 trades are still open: XAUUSD Long and EURUSD Short. They stay open, and you can still close them." */
export function openTradesText(trades: { symbol: string; side: TradeSide }[]) {
	const names = trades
		.slice(0, MAX_NAMES)
		.map(({ symbol, side }) => `${symbol} ${TRADE_SIDE_LABEL[side]}`);
	const more = trades.length - names.length;
	const list =
		more > 0 ? `${names.join(", ")} and ${more} more` : names.join(", ");
	return trades.length === 1
		? `1 trade is still open: ${list}. It stays open, and you can still close it in the archived account.`
		: `${plural(trades.length, "trade")} are still open: ${list}. They stay open, and you can still close them in the archived account.`;
}
