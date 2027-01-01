CREATE TABLE "trading_session_settings" (
	"user_id" text PRIMARY KEY NOT NULL,
	"sessions" jsonb,
	"is_change_unseen" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "trading_session_settings" ADD CONSTRAINT "trading_session_settings_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
-- These traders saw the fixed UTC windows, so the app tells them one time that the windows changed.
INSERT INTO "trading_session_settings" ("user_id", "is_change_unseen")
SELECT DISTINCT "trades"."user_id", true FROM "trades"
INNER JOIN "portfolios" ON "portfolios"."id" = "trades"."portfolio_id" AND NOT "portfolios"."is_sample"
ON CONFLICT DO NOTHING;
