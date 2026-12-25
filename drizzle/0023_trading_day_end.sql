ALTER TABLE "review_periods" ADD COLUMN "day_ends_at_snapshot" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "risk_rule_versions" ADD COLUMN "day_ends_at" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "portfolios" ADD COLUMN "day_ends_at" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "portfolios" ADD CONSTRAINT "portfolios_day_ends_at" CHECK ("portfolios"."day_ends_at" between 0 and 23);