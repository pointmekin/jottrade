ALTER TABLE "portfolios" ADD COLUMN "breakeven_within" numeric;--> statement-breakpoint
ALTER TABLE "portfolios" ADD COLUMN "breakeven_unit" text DEFAULT 'AMOUNT' NOT NULL;--> statement-breakpoint
ALTER TABLE "portfolios" ADD CONSTRAINT "portfolios_breakeven_within" CHECK ("portfolios"."breakeven_within" >= 0);--> statement-breakpoint
ALTER TABLE "portfolios" ADD CONSTRAINT "portfolios_breakeven_unit" CHECK ("portfolios"."breakeven_unit" in ('AMOUNT', 'R'));