-- Every row with an import hash came from an Exness file. The first importer did not write the source.
UPDATE "trades" SET "broker_source" = 'exness' WHERE "import_hash" IS NOT NULL AND "broker_source" IS NULL;--> statement-breakpoint
-- A position that was grouped before its rows had a source has none either.
UPDATE "trades" AS "position" SET "broker_source" = "leg"."broker_source" FROM "trades" AS "leg" WHERE "leg"."grouped_into_id" = "position"."id" AND "leg"."broker_source" IS NOT NULL AND "position"."broker_source" IS NULL;
