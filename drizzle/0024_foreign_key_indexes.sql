CREATE INDEX "idx_import_identities_trade" ON "import_identities" USING btree ("trade_id") WHERE "import_identities"."trade_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_import_identities_cash_flow" ON "import_identities" USING btree ("cash_flow_id") WHERE "import_identities"."cash_flow_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_import_identities_batch" ON "import_identities" USING btree ("batch_id");--> statement-breakpoint
CREATE INDEX "idx_import_identities_recorded" ON "import_identities" USING btree ("recorded_record_id");--> statement-breakpoint
CREATE INDEX "idx_trade_executions_source_trade" ON "trade_executions" USING btree ("source_trade_id") WHERE "trade_executions"."source_trade_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_trades_grouped_into" ON "trades" USING btree ("grouped_into_id") WHERE "trades"."grouped_into_id" IS NOT NULL;