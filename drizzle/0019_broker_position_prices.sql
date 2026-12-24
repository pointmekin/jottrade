CREATE TABLE "broker_position_prices" (
	"connection_id" integer NOT NULL,
	"ticket" text NOT NULL,
	"price" numeric,
	"floating_result" numeric,
	"currency" text NOT NULL,
	"gap" text,
	"read_at" timestamp with time zone NOT NULL,
	CONSTRAINT "broker_position_prices_connection_id_ticket_pk" PRIMARY KEY("connection_id","ticket")
);
--> statement-breakpoint
ALTER TABLE "broker_position_prices" ADD CONSTRAINT "broker_position_prices_connection_id_broker_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."broker_connections"("id") ON DELETE cascade ON UPDATE no action;