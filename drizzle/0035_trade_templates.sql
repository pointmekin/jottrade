CREATE TABLE "trade_template_defaults" (
	"portfolio_id" integer PRIMARY KEY NOT NULL,
	"template_id" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trade_templates" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"values" jsonb NOT NULL,
	"sample_account_id" integer,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "trade_template_defaults" ADD CONSTRAINT "trade_template_defaults_portfolio_id_portfolios_id_fk" FOREIGN KEY ("portfolio_id") REFERENCES "public"."portfolios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trade_template_defaults" ADD CONSTRAINT "trade_template_defaults_template_id_trade_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."trade_templates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trade_templates" ADD CONSTRAINT "trade_templates_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trade_templates" ADD CONSTRAINT "trade_templates_sample_account_id_portfolios_id_fk" FOREIGN KEY ("sample_account_id") REFERENCES "public"."portfolios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_trade_template_defaults_template" ON "trade_template_defaults" USING btree ("template_id");--> statement-breakpoint
CREATE UNIQUE INDEX "trade_templates_user_name_unique" ON "trade_templates" USING btree ("user_id",coalesce("sample_account_id", 0),lower("name"));--> statement-breakpoint
CREATE INDEX "idx_trade_templates_sample_account" ON "trade_templates" USING btree ("sample_account_id") WHERE "trade_templates"."sample_account_id" IS NOT NULL;