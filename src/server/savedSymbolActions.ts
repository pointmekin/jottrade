import { createServerFn } from "@tanstack/react-start";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { loadSavedSymbols, SAVED_SYMBOL_COLUMNS } from "@/db/saved-symbols";
import { savedSymbols } from "@/db/schema";
import { saveSymbolSchema } from "@/lib/contract";
import { authMiddleware } from "./auth-middleware";

export const getSavedSymbols = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.handler(({ context }) => loadSavedSymbols(context.userId));

/** Adds the symbol, or replaces its contract. It never writes a trade. */
export const saveSymbol = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(saveSymbolSchema)
	.handler(async ({ data, context }) => {
		const { symbol, ...input } = data;
		const contract = { ...input, tickSize: input.tickSize || null };
		const [saved] = await db
			.insert(savedSymbols)
			.values({ ...contract, symbol, userId: context.userId })
			.onConflictDoUpdate({
				target: [savedSymbols.userId, savedSymbols.symbol],
				set: { ...contract, updatedAt: new Date() },
			})
			.returning(SAVED_SYMBOL_COLUMNS);
		return saved;
	});

export const deleteSavedSymbol = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(z.object({ id: z.number().int().positive() }))
	.handler(async ({ data, context }) => {
		const deleted = await db
			.delete(savedSymbols)
			.where(
				and(
					eq(savedSymbols.id, data.id),
					eq(savedSymbols.userId, context.userId),
				),
			)
			.returning({ id: savedSymbols.id });
		if (!deleted.length) throw new Error("Saved symbol not found.");
		return { success: true };
	});
