import { sql } from "drizzle-orm";
import {
	index,
	integer,
	jsonb,
	pgTable,
	serial,
	text,
	timestamp,
	uniqueIndex,
} from "drizzle-orm/pg-core";
import type { TradeTemplateValues } from "@/lib/trade-template";
import { portfolios, user } from "./trading-schema";

/** Parts of the "Log trade" form under a name. A trade that starts from one keeps no link to it. */
export const tradeTemplates = pgTable(
	"trade_templates",
	{
		id: serial("id").primaryKey(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		name: text("name").notNull(),
		values: jsonb("values").$type<TradeTemplateValues>().notNull(),
		/** The sample account that holds the template. It goes away with that account. */
		sampleAccountId: integer("sample_account_id").references(
			() => portfolios.id,
			{ onDelete: "cascade" },
		),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at")
			.defaultNow()
			.$onUpdate(() => new Date())
			.notNull(),
	},
	(t) => [
		uniqueIndex("trade_templates_user_name_unique").on(
			t.userId,
			sql`coalesce(${t.sampleAccountId}, 0)`,
			sql`lower(${t.name})`,
		),
		index("idx_trade_templates_sample_account")
			.on(t.sampleAccountId)
			.where(sql`${t.sampleAccountId} IS NOT NULL`),
	],
);

/** The template that a new trade of an account starts with. An account has one at most. */
export const tradeTemplateDefaults = pgTable(
	"trade_template_defaults",
	{
		portfolioId: integer("portfolio_id")
			.primaryKey()
			.references(() => portfolios.id, { onDelete: "cascade" }),
		templateId: integer("template_id")
			.notNull()
			.references(() => tradeTemplates.id, { onDelete: "cascade" }),
	},
	(t) => [index("idx_trade_template_defaults_template").on(t.templateId)],
);
