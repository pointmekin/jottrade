import { TRADE_SIDE_LABEL, type TradeSide } from "./trade";

/** How long a deleted trade can come back. */
export const TRADE_BIN_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

export type DeletedTrade = {
	id: number;
	symbol: string;
	side: TradeSide;
	entryDate: Date;
	netPnl: string | null;
	portfolioId: number;
	accountName: string;
	currency: string;
	deletedAt: Date;
};

/** "AAPL long trade" */
export const tradeName = ({
	symbol,
	side,
}: Pick<DeletedTrade, "symbol" | "side">) =>
	`${symbol} ${TRADE_SIDE_LABEL[side].toLowerCase()} trade`;

/** The rounded days until the trade goes away for good. */
export const daysLeft = (deletedAt: Date, now: Date) =>
	Math.max(
		0,
		Math.round((deletedAt.getTime() - now.getTime()) / DAY_MS + TRADE_BIN_DAYS),
	);

export function daysLeftText(deletedAt: Date, now = new Date()) {
	const days = daysLeft(deletedAt, now);
	if (days === 0) return "Goes away today";
	return `Goes away in ${days} ${days === 1 ? "day" : "days"}`;
}
