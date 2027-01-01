CREATE TABLE "prop_entries" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"portfolio_id" integer NOT NULL,
	"kind" text NOT NULL,
	"occurred_on" date NOT NULL,
	"amount" numeric NOT NULL,
	"currency" text NOT NULL,
	"note" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "prop_entries_amount" CHECK ("prop_entries"."amount" > 0),
	CONSTRAINT "prop_entries_kind" CHECK ("prop_entries"."kind" in ('CHALLENGE_FEE', 'RESET', 'OTHER_FEE', 'REFUND', 'PAYOUT'))
);
--> statement-breakpoint
ALTER TABLE "prop_entries" ADD CONSTRAINT "prop_entries_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prop_entries" ADD CONSTRAINT "prop_entries_portfolio_id_portfolios_id_fk" FOREIGN KEY ("portfolio_id") REFERENCES "public"."portfolios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "prop_entries_user_idx" ON "prop_entries" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "prop_entries_portfolio_idx" ON "prop_entries" USING btree ("portfolio_id");