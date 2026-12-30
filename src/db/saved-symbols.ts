import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { savedSymbols } from "@/db/schema";

export const SAVED_SYMBOL_COLUMNS = {
	id: savedSymbols.id,
	symbol: savedSymbols.symbol,
	market: savedSymbols.market,
	sizeUnit: savedSymbols.sizeUnit,
	pointValue: savedSymbols.pointValue,
	tickSize: savedSymbols.tickSize,
	quoteCurrency: savedSymbols.quoteCurrency,
};

export const loadSavedSymbols = (userId: string) =>
	db
		.select(SAVED_SYMBOL_COLUMNS)
		.from(savedSymbols)
		.where(eq(savedSymbols.userId, userId))
		.orderBy(asc(savedSymbols.symbol));
