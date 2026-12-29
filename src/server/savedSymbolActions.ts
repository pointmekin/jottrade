import { createServerFn } from "@tanstack/react-start";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { savedSymbols } from "@/db/schema";
import { saveSymbolSchema } from "@/lib/contract";
import { authMiddleware } from "./auth-middleware";

const columns = {
	id: savedSymbols.id,
	symbol: savedSymbols.symbol,
	market: savedSymbols.market,
	sizeUnit: savedSymbols.sizeUnit,
	pointValue: savedSymbols.pointValue,
	tickSize: savedSymbols.tickSize,
	quoteCurrency: savedSymbols.quoteCurrency,
};

export const getSavedSymbols = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.handler(({ context }) =>
		db
			.select(columns)
			.from(savedSymbols)
			.where(eq(savedSymbols.userId, context.userId))
			.orderBy(asc(savedSymbols.symbol)),
	);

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
			.returning(columns);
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
