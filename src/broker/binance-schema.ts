import { z } from "zod";

const decimal = z.string().regex(/^[+-]?\d+(?:\.\d+)?$/);
/** A price is extra, so a missing or unreadable one must not stop the sync. */
const optionalDecimal = decimal.nullable().catch(null);
const time = z.number().transform((value) => new Date(value).toISOString());

export const errorSchema = z.object({ code: z.number() });

export const balancesSchema = z.array(
	// JotTrade puts a colon after the account ID in a record ID.
	z.object({ accountAlias: z.string().regex(/^[^:]+$/) }),
);

export const accountSchema = z.object({
	assets: z.array(
		z.object({
			asset: z.string(),
			walletBalance: decimal,
			marginBalance: decimal,
			initialMargin: decimal,
		}),
	),
});
export type BinanceAccount = z.infer<typeof accountSchema>;

export const positionsSchema = z.array(
	z.object({
		symbol: z.string(),
		positionSide: z.string(),
		positionAmt: decimal,
		entryPrice: decimal,
		markPrice: optionalDecimal,
		unRealizedProfit: optionalDecimal,
		marginAsset: z.string(),
	}),
);
export type BinancePositionRisk = z.infer<typeof positionsSchema>[number];

export const incomeSchema = z.array(
	z.object({
		symbol: z.string().nullish(),
		incomeType: z.string(),
		income: decimal,
		asset: z.string(),
		time,
		tranId: z.string(),
		tradeId: z.string().nullish(),
	}),
);
export type BinanceIncome = z.infer<typeof incomeSchema>[number];

export const fillsSchema = z.array(
	z.object({
		id: z.number().int(),
		symbol: z.string(),
		side: z.enum(["BUY", "SELL"]),
		positionSide: z.string(),
		price: decimal,
		qty: decimal,
		realizedPnl: decimal,
		marginAsset: z.string(),
		time,
	}),
);
export type BinanceFill = z.infer<typeof fillsSchema>[number];

/** Each candle starts with its open time and its open price. */
export const candlesSchema = z.array(
	z.tuple([z.number(), decimal]).rest(z.unknown()),
);

const price = z.coerce.number().positive();
/** The open time, then open, high, low and close. The rest is volume. */
export const candleHistorySchema = z.array(
	z.tuple([z.number(), price, price, price, price]).rest(z.unknown()),
);
