import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { archiveAccount, restoreAccount } from "@/db/account-archive";
import { authMiddleware } from "./auth-middleware";

const accountIdSchema = z.object({ id: z.number().int().positive() });

/** Changes no trade, result, review or rule. */
export const archiveTradingAccount = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(accountIdSchema)
	.handler(async ({ data, context }) => {
		await archiveAccount(context.userId, data.id);
		return { success: true };
	});

export const restoreTradingAccount = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(accountIdSchema)
	.handler(async ({ data, context }) => {
		await restoreAccount(context.userId, data.id);
		return { success: true };
	});
