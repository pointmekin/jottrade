CREATE TABLE "broker_connections" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"portfolio_id" integer NOT NULL,
	"external_account_id" text NOT NULL,
	"encrypted_key" text NOT NULL,
	"key_hint" text NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"account" jsonb,
	"synced_through" timestamp with time zone,
	"last_synced_at" timestamp with time zone,
	"last_error" text,
	"sync_started_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "broker_deals" (
	"id" serial PRIMARY KEY NOT NULL,
	"connection_id" integer NOT NULL,
	"deal_id" text NOT NULL,
	"position_id" text,
	"deal" jsonb NOT NULL,
	"stored_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "import_batches" ADD COLUMN "broker_connection_id" integer;--> statement-breakpoint
ALTER TABLE "broker_connections" ADD CONSTRAINT "broker_connections_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "broker_connections" ADD CONSTRAINT "broker_connections_portfolio_id_portfolios_id_fk" FOREIGN KEY ("portfolio_id") REFERENCES "public"."portfolios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "broker_deals" ADD CONSTRAINT "broker_deals_connection_id_broker_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."broker_connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "broker_connections_portfolio_unique" ON "broker_connections" USING btree ("portfolio_id");--> statement-breakpoint
CREATE UNIQUE INDEX "broker_connections_user_account_unique" ON "broker_connections" USING btree ("user_id","external_account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "broker_deals_connection_deal_unique" ON "broker_deals" USING btree ("connection_id","deal_id");--> statement-breakpoint
CREATE INDEX "idx_broker_deals_position" ON "broker_deals" USING btree ("connection_id","position_id");--> statement-breakpoint
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_broker_connection_id_broker_connections_id_fk" FOREIGN KEY ("broker_connection_id") REFERENCES "public"."broker_connections"("id") ON DELETE set null ON UPDATE no action;