import { sql } from "drizzle-orm";
import {
	index,
	integer,
	pgTable,
	primaryKey,
	serial,
	text,
	timestamp,
	uniqueIndex,
} from "drizzle-orm/pg-core";
import { TagColor } from "@/lib/trade-tag";
import { sampleAccountId, trades, user } from "./trading-schema";

export const tags = pgTable(
	"tags",
	{
		id: serial("id").primaryKey(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		name: text("name").notNull(),
		color: text("color").$type<TagColor>().default(TagColor.Gray).notNull(),
		sampleAccountId: sampleAccountId(),
		createdAt: timestamp("created_at").defaultNow().notNull(),
	},
	(t) => [
		index("idx_tags_sample_account")
			.on(t.sampleAccountId)
			.where(sql`${t.sampleAccountId} IS NOT NULL`),
		uniqueIndex("tags_user_name_unique").on(t.userId, sql`lower(${t.name})`),
	],
);

export const tradeTags = pgTable(
	"trade_tags",
	{
		tradeId: integer("trade_id")
			.notNull()
			.references(() => trades.id, { onDelete: "cascade" }),
		tagId: integer("tag_id")
			.notNull()
			.references(() => tags.id, { onDelete: "cascade" }),
		createdAt: timestamp("created_at").defaultNow().notNull(),
	},
	(t) => [
		primaryKey({ columns: [t.tradeId, t.tagId] }),
		index("idx_trade_tags_tag").on(t.tagId),
	],
);
