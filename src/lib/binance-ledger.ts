import Decimal from "decimal.js";
import type { LedgerDeal } from "./broker-ledger";

export const BinanceDealType = {
	/** A trade: it moves a position. `profit` repeats what a REALIZED_PNL record books. */
	Fill: "fill",
	/** The size of a position before the first trade in the ledger. Its deal ID is the ticket of the trade. */
	Start: "start",
	// The rest are the income types of Binance. They are the only source of money.
	RealizedPnl: "REALIZED_PNL",
	Commission: "COMMISSION",
	FundingFee: "FUNDING_FEE",
	SpecialFundingFee: "SPECIAL_FUNDING_FEE",
} as const;

/** A trade, an income record or a start size. `positionId` is the symbol. Money is in dollars. */
export type BinanceDeal = LedgerDeal & {
	/** BOTH, LONG or SHORT. Only on a trade and a start size. */
	positionSide: string | null;
	tradeId: string | null;
	/** True for a fee paid in BNB: a cost, but not a change of the dollar balance. */
	isOutsideBalance: boolean;
};

export type BinancePosition = {
	symbol: string;
	positionSide: string;
	/** Negative for a short position. */
	amount: string;
	entryPrice: string;
};

export const money = (value: string | null) => new Decimal(value ?? 0);

export const isTradeIncome = ({ type }: BinanceDeal) =>
	type === BinanceDealType.RealizedPnl || type === BinanceDealType.Commission;

export const isFunding = ({ type }: BinanceDeal) =>
	type === BinanceDealType.FundingFee ||
	type === BinanceDealType.SpecialFundingFee;

/** In hedge mode, one symbol has a long and a short position at the same time. */
export const marketKey = (item: {
	symbol: string | null;
	positionSide: string | null;
}) => `${item.symbol}:${item.positionSide}`;

/** Positive for a buy, negative for a sell. */
export const signedVolume = (deal: BinanceDeal) =>
	deal.direction === "sell" ? money(deal.volume).negated() : money(deal.volume);
