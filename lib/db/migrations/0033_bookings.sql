CREATE TABLE "booking_counters" (
	"project_id" uuid PRIMARY KEY NOT NULL,
	"last" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "booking_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"actor" text NOT NULL,
	"kind" text NOT NULL,
	"from_status" text,
	"to_status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "booking_load" (
	"project_id" uuid NOT NULL,
	"day" date NOT NULL,
	"cells" integer[] NOT NULL,
	CONSTRAINT "booking_load_project_id_day_pk" PRIMARY KEY("project_id","day")
);
--> statement-breakpoint
CREATE TABLE "booking_services" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"key" text NOT NULL,
	"name" jsonb NOT NULL,
	"duration_min" integer NOT NULL,
	"price_minor" bigint,
	"currency" text,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "booking_settings" (
	"project_id" uuid PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"config" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bookings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"token_hash" text NOT NULL,
	"status" text DEFAULT 'requested' NOT NULL,
	"service_key" text NOT NULL,
	"service" jsonb NOT NULL,
	"day" date NOT NULL,
	"start_min" integer NOT NULL,
	"start_at" timestamp with time zone NOT NULL,
	"end_at" timestamp with time zone NOT NULL,
	"cell_from" integer NOT NULL,
	"cell_to" integer NOT NULL,
	"people" integer NOT NULL,
	"customer_name" text,
	"customer_phone" text,
	"note" text,
	"lang" text,
	"cancelled_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"confirmed_at" timestamp with time zone,
	"done_at" timestamp with time zone,
	"no_show_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"expired_at" timestamp with time zone,
	"anonymised_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bookings_seq_range" CHECK ("bookings"."seq" between 1 and 999999),
	CONSTRAINT "bookings_cells" CHECK ("bookings"."cell_from" >= 0 and "bookings"."cell_to" <= 288 and "bookings"."cell_from" < "bookings"."cell_to" and "bookings"."people" >= 1)
);
--> statement-breakpoint
ALTER TABLE "booking_counters" ADD CONSTRAINT "booking_counters_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_events" ADD CONSTRAINT "booking_events_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_load" ADD CONSTRAINT "booking_load_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_services" ADD CONSTRAINT "booking_services_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_settings" ADD CONSTRAINT "booking_settings_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "booking_events_booking_idx" ON "booking_events" USING btree ("booking_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "booking_services_project_key_uq" ON "booking_services" USING btree ("project_id","key");--> statement-breakpoint
CREATE UNIQUE INDEX "bookings_project_seq_uq" ON "bookings" USING btree ("project_id","seq");--> statement-breakpoint
CREATE INDEX "bookings_project_start_idx" ON "bookings" USING btree ("project_id","start_at");--> statement-breakpoint
CREATE INDEX "bookings_open_idx" ON "bookings" USING btree ("project_id","start_at") WHERE "bookings"."status" in ('requested', 'confirmed');--> statement-breakpoint
CREATE INDEX "bookings_requested_start_idx" ON "bookings" USING btree ("start_at") WHERE "bookings"."status" = 'requested';--> statement-breakpoint
CREATE INDEX "bookings_day_open_idx" ON "bookings" USING btree ("day") WHERE "bookings"."status" in ('requested', 'confirmed');--> statement-breakpoint
CREATE INDEX "bookings_retention_idx" ON "bookings" USING btree ("start_at") WHERE "bookings"."anonymised_at" is null;