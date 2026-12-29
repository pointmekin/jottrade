import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { listDeletedTrades, restoreTrade } from "@/db/trade-bin";
import { deleteForGood } from "@/db/trade-removal";
import { authMiddleware } from "./auth-middleware";

const tradeIdSchema = z.object({ id: z.number().int().positive() });

export const getDeletedTrades = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.handler(({ context }) => listDeletedTrades(context.userId));

export const restoreDeletedTrade = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(tradeIdSchema)
	.handler(async ({ data, context }) => {
		await restoreTrade(context.userId, data.id);
		return { success: true };
	});

export const deleteTradeForGood = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(tradeIdSchema)
	.handler(async ({ data, context }) => {
		await deleteForGood(context.userId, data.id);
		return { success: true };
	});
