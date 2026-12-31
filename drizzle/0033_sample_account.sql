ALTER TABLE "portfolios" ADD COLUMN "is_sample" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "strategies" ADD COLUMN "sample_account_id" integer;--> statement-breakpoint
ALTER TABLE "tags" ADD COLUMN "sample_account_id" integer;--> statement-breakpoint
ALTER TABLE "strategies" ADD CONSTRAINT "strategies_sample_account_id_portfolios_id_fk" FOREIGN KEY ("sample_account_id") REFERENCES "public"."portfolios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tags" ADD CONSTRAINT "tags_sample_account_id_portfolios_id_fk" FOREIGN KEY ("sample_account_id") REFERENCES "public"."portfolios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "portfolios_user_sample_unique" ON "portfolios" USING btree ("user_id") WHERE is_sample;--> statement-breakpoint
CREATE INDEX "idx_strategies_sample_account" ON "strategies" USING btree ("sample_account_id") WHERE "strategies"."sample_account_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_tags_sample_account" ON "tags" USING btree ("sample_account_id") WHERE "tags"."sample_account_id" IS NOT NULL;