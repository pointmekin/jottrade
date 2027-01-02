import { pgTable, text, timestamp } from "drizzle-orm/pg-core";
import type { ChartView } from "@/lib/chart-view";
import { user } from "./trading-schema";

/** One choice for each trader, for all trades. Without a row, the trader has the JotTrade chart. */
export const chartPreferences = pgTable("chart_preferences", {
	userId: text("user_id")
		.primaryKey()
		.references(() => user.id, { onDelete: "cascade" }),
	view: text("view").$type<ChartView>().notNull(),
	updatedAt: timestamp("updated_at")
		.defaultNow()
		.$onUpdate(() => new Date())
		.notNull(),
});
