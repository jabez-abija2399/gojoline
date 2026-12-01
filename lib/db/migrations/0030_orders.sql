CREATE TABLE "order_counters" (
	"project_id" uuid PRIMARY KEY NOT NULL,
	"last" integer NOT NULL,
	"blocked_on" date,
	"blocked" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "order_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"actor" text NOT NULL,
	"kind" text NOT NULL,
	"from_status" text,
	"to_status" text NOT NULL,
	"ref" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"token_hash" text NOT NULL,
	"status" text DEFAULT 'placed' NOT NULL,
	"lines" jsonb NOT NULL,
	"currency" text NOT NULL,
	"total_minor" bigint NOT NULL,
	"lang" text,
	"method" text NOT NULL,
	"customer_name" text,
	"customer_phone" text,
	"address" text,
	"note" text,
	"tx_ref" text,
	"tx_ref_norm" text,
	"claims" integer DEFAULT 0 NOT NULL,
	"tx_method" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"claimed_at" timestamp with time zone,
	"confirmed_at" timestamp with time zone,
	"paid_at" timestamp with time zone,
	"ready_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"anonymised_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_seq_range" CHECK ("orders"."seq" between 1 and 239976)
);
--> statement-breakpoint
ALTER TABLE "order_counters" ADD CONSTRAINT "order_counters_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_events_order_idx" ON "order_events" USING btree ("order_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "orders_project_seq_uq" ON "orders" USING btree ("project_id","seq");--> statement-breakpoint
CREATE INDEX "orders_open_idx" ON "orders" USING btree ("project_id","seq" DESC NULLS LAST) WHERE "orders"."status" in ('placed', 'payment_claimed', 'confirmed', 'paid', 'ready');--> statement-breakpoint
CREATE INDEX "orders_project_status_idx" ON "orders" USING btree ("project_id","status","seq" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "orders_retention_idx" ON "orders" USING btree ("created_at") WHERE "orders"."anonymised_at" is null;--> statement-breakpoint
CREATE INDEX "orders_project_tx_ref_idx" ON "orders" USING btree ("project_id","tx_ref_norm") WHERE "orders"."tx_ref_norm" is not null;