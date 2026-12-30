CREATE TABLE "import_formats" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"format" jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "import_batches" ADD COLUMN "format" jsonb;--> statement-breakpoint
ALTER TABLE "import_identities" ADD COLUMN "source_fingerprint" text;--> statement-breakpoint
ALTER TABLE "import_formats" ADD CONSTRAINT "import_formats_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "import_formats_user_name_unique" ON "import_formats" USING btree ("user_id","name");