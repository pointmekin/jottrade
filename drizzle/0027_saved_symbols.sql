CREATE TABLE "saved_symbols" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"symbol" text NOT NULL,
	"market" text NOT NULL,
	"size_unit" text NOT NULL,
	"point_value" numeric NOT NULL,
	"tick_size" numeric,
	"quote_currency" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "saved_symbols" ADD CONSTRAINT "saved_symbols_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "saved_symbols_user_symbol_unique" ON "saved_symbols" USING btree ("user_id","symbol");