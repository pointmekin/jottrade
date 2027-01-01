import { sql } from "drizzle-orm";
import {
	check,
	date,
	index,
	integer,
	numeric,
	pgTable,
	serial,
	text,
	timestamp,
} from "drizzle-orm/pg-core";
import type { PropEntryKind } from "@/lib/prop-entry";
import { portfolios, user } from "./trading-schema";

// What a trader pays to a prop firm and gets from it. This money is outside the trading account, so no balance or metric reads it.
export const propEntries = pgTable(
	"prop_entries",
	{
		id: serial("id").primaryKey(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		portfolioId: integer("portfolio_id")
			.notNull()
			.references(() => portfolios.id, { onDelete: "cascade" }),
		kind: text("kind").$type<PropEntryKind>().notNull(),
		occurredOn: date("occurred_on").notNull(),
		/** Always above zero. The kind says if it was paid or received. */
		amount: numeric("amount").notNull(),
		/** What the trader paid with. It can differ from the currency of the account. */
		currency: text("currency").notNull(),
		note: text("note"),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at")
			.defaultNow()
			.$onUpdate(() => new Date())
			.notNull(),
	},
	(table) => [
		index("prop_entries_user_idx").on(table.userId),
		index("prop_entries_portfolio_idx").on(table.portfolioId),
		check("prop_entries_amount", sql`${table.amount} > 0`),
		check(
			"prop_entries_kind",
			sql`${table.kind} in ('CHALLENGE_FEE', 'RESET', 'OTHER_FEE', 'REFUND', 'PAYOUT')`,
		),
	],
);
