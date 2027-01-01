import { boolean, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import type { SessionWindow } from "@/lib/trading-session";
import { user } from "./trading-schema";

/** One list for each trader. Without a row, the trader has the sessions that JotTrade starts with. */
export const tradingSessionSettings = pgTable("trading_session_settings", {
	userId: text("user_id")
		.primaryKey()
		.references(() => user.id, { onDelete: "cascade" }),
	/** In the order of the trader. Null is the list that JotTrade starts with. */
	sessions: jsonb("sessions").$type<SessionWindow[]>(),
	/** The migration sets it for each trader who knew the fixed UTC windows. */
	isChangeUnseen: boolean("is_change_unseen").default(false).notNull(),
	updatedAt: timestamp("updated_at")
		.defaultNow()
		.$onUpdate(() => new Date())
		.notNull(),
});
