import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
	loadSessionSettings,
	markChangeSeen,
	saveSessions,
} from "@/db/trading-sessions";
import { sessionListSchema } from "@/lib/trading-session";
import { authMiddleware } from "./auth-middleware";

export const getTradingSessions = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.handler(({ context }) => loadSessionSettings(context.userId));

/** Replaces the whole list. It never writes a trade. */
export const saveTradingSessions = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(z.object({ sessions: sessionListSchema }))
	.handler(({ data, context }) => saveSessions(context.userId, data.sessions));

export const dismissSessionChange = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.handler(async ({ context }) => {
		await markChangeSeen(context.userId);
		return { success: true };
	});
