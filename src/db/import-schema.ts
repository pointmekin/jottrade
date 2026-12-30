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
import type { BatchFormat, CsvFormat } from "@/lib/csv-format";
import type {
	ImportOutcome,
	ImportPreviewRow,
	ImportSummary,
} from "@/lib/import-batch";
import { brokerConnections } from "./broker-schema";
import { cashFlows, portfolios, trades, user } from "./trading-schema";

export const importBatches = pgTable(
	"import_batches",
	{
		id: text("id").primaryKey(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		portfolioId: integer("portfolio_id")
			.notNull()
			.references(() => portfolios.id, { onDelete: "cascade" }),
		revision: integer("revision").notNull().default(0),
		kind: text("kind").notNull(),
		state: text("state").notNull().default("staged"),
		fileName: text("file_name").notNull(),
		fileHash: text("file_hash").notNull(),
		sourceCurrency: text("source_currency").notNull(),
		parserVersion: integer("parser_version").notNull().default(2),
		rows: jsonb("rows").$type<ImportPreviewRow[]>().notNull(),
		outcomes: jsonb("outcomes").$type<ImportOutcome[]>().notNull().default([]),
		summary: jsonb("summary").$type<ImportSummary>().notNull(),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		expiresAt: timestamp("expires_at").notNull(),
		committedAt: timestamp("committed_at"),
		undoneAt: timestamp("undone_at"),
		// Set when a broker sync made the batch; null for a CSV file.
		brokerConnectionId: integer("broker_connection_id").references(
			() => brokerConnections.id,
			{ onDelete: "set null" },
		),
		/** How the columns of the file were matched. Null for a file that JotTrade knows. */
		format: jsonb("format").$type<BatchFormat>(),
	},
	(t) => [index("idx_import_batches_account").on(t.userId, t.portfolioId)],
);
export const importIdentities = pgTable(
	"import_identities",
	{
		id: serial("id").primaryKey(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		portfolioId: integer("portfolio_id")
			.notNull()
			.references(() => portfolios.id, { onDelete: "cascade" }),
		kind: text("kind").notNull(),
		/** The identity of the trade or the entry that JotTrade read. */
		fingerprint: text("fingerprint").notNull(),
		/** The identity of the row as it is in the file. Only a file with matched columns has it. */
		sourceFingerprint: text("source_fingerprint"),
		occurrence: integer("occurrence").default(0).notNull(),
		tradeId: integer("trade_id").references(() => trades.id, {
			onDelete: "set null",
		}),
		cashFlowId: integer("cash_flow_id").references(() => cashFlows.id, {
			onDelete: "set null",
		}),
		recordedRecordId: integer("recorded_record_id").notNull(),
		state: text("state").notNull().default("active"),
		batchId: text("batch_id")
			.notNull()
			.references(() => importBatches.id, { onDelete: "cascade" }),
	},
	(t) => [
		uniqueIndex("import_identity_account_version_unique").on(
			t.userId,
			t.portfolioId,
			t.kind,
			t.fingerprint,
			t.occurrence,
		),
		index("idx_import_identities_trade")
			.on(t.tradeId)
			.where(sql`${t.tradeId} IS NOT NULL`),
		index("idx_import_identities_cash_flow")
			.on(t.cashFlowId)
			.where(sql`${t.cashFlowId} IS NOT NULL`),
		index("idx_import_identities_batch").on(t.batchId),
		index("idx_import_identities_recorded").on(t.recordedRecordId),
	],
);

/** The columns that a trader matched, to use again for a file with the same columns. */
export const importFormats = pgTable(
	"import_formats",
	{
		id: serial("id").primaryKey(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		name: text("name").notNull(),
		format: jsonb("format").$type<CsvFormat>().notNull(),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at")
			.defaultNow()
			.$onUpdate(() => new Date())
			.notNull(),
	},
	(t) => [uniqueIndex("import_formats_user_name_unique").on(t.userId, t.name)],
);
