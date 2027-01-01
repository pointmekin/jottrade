ALTER TABLE "portfolios" ADD COLUMN "overall_limit_kind" text DEFAULT 'FIXED' NOT NULL;--> statement-breakpoint
ALTER TABLE "portfolios" ADD COLUMN "overall_limit_stop" text;--> statement-breakpoint
ALTER TABLE "portfolios" ADD COLUMN "overall_limit_stop_balance" numeric;--> statement-breakpoint
ALTER TABLE "portfolios" ADD CONSTRAINT "portfolios_overall_limit_kind" CHECK ("portfolios"."overall_limit_kind" in ('FIXED', 'TRAILING'));--> statement-breakpoint
ALTER TABLE "portfolios" ADD CONSTRAINT "portfolios_overall_limit_stop" CHECK ("portfolios"."overall_limit_stop" in ('START', 'BALANCE', 'NEVER'));--> statement-breakpoint
ALTER TABLE "portfolios" ADD CONSTRAINT "portfolios_overall_limit_trailing" CHECK ("portfolios"."overall_limit_kind" = 'FIXED' or ("portfolios"."overall_limit_stop" is not null and ("portfolios"."overall_limit_stop" <> 'BALANCE' or "portfolios"."overall_limit_stop_balance" is not null)));