import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { loadTradeCandles } from "@/broker/trade-candles";
import type { CandleAnswer } from "@/lib/trade-candles";
import { authMiddleware } from "./auth-middleware";

/** The browser names only the trade. The server finds the instrument, the account and the time. */
export const getTradeCandles = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(z.object({ tradeId: z.number().int().positive() }))
	.handler(
		async ({ data, context }): Promise<CandleAnswer> =>
			loadTradeCandles(context.userId, data.tradeId),
	);
