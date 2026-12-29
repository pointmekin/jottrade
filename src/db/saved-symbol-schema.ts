import {
	numeric,
	pgTable,
	serial,
	text,
	timestamp,
	uniqueIndex,
} from "drizzle-orm/pg-core";
import type { QuantityUnit } from "@/lib/instruments";
import type { Market } from "@/lib/trade-risk-schema";
import { user } from "./trading-schema";

// The contract that a new trade in the symbol starts with. A trade keeps its own copy.
export const savedSymbols = pgTable(
	"saved_symbols",
	{
		id: serial("id").primaryKey(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		/** In the letters of `trades.symbol`: no outer spaces, all capitals. */
		symbol: text("symbol").notNull(),
		market: text("market").$type<Market>().notNull(),
		sizeUnit: text("size_unit").$type<QuantityUnit>().notNull(),
		/** The money of a price move of 1.00, for a size of 1. */
		pointValue: numeric("point_value").notNull(),
		tickSize: numeric("tick_size"),
		quoteCurrency: text("quote_currency").notNull(),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at")
			.defaultNow()
			.$onUpdate(() => new Date())
			.notNull(),
	},
	(t) => [
		uniqueIndex("saved_symbols_user_symbol_unique").on(t.userId, t.symbol),
	],
);
