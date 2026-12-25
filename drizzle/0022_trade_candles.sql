CREATE TABLE "trade_candles" (
	"trade_id" integer PRIMARY KEY NOT NULL,
	"connection_id" integer NOT NULL,
	"request" text NOT NULL,
	"candles" jsonb,
	"read_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"claimed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "broker_connections" ADD COLUMN "candles_after" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "trade_candles" ADD CONSTRAINT "trade_candles_trade_id_trades_id_fk" FOREIGN KEY ("trade_id") REFERENCES "public"."trades"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trade_candles" ADD CONSTRAINT "trade_candles_connection_id_broker_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."broker_connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_trade_candles_connection" ON "trade_candles" USING btree ("connection_id");