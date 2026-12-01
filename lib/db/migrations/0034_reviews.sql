CREATE TABLE "review_counters" (
	"project_id" uuid PRIMARY KEY NOT NULL,
	"last" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"name" text,
	"initials_only" boolean DEFAULT false NOT NULL,
	"rating" smallint,
	"text" text,
	"lang" text,
	"contact" text,
	"sender_hash" text,
	"sender_day" date NOT NULL,
	"reply" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"approved_at" timestamp with time zone,
	"replied_at" timestamp with time zone,
	"anonymised_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reviews_rating_range" CHECK ("reviews"."rating" is null or "reviews"."rating" between 1 and 5)
);
--> statement-breakpoint
ALTER TABLE "review_counters" ADD CONSTRAINT "review_counters_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "reviews_project_seq_uq" ON "reviews" USING btree ("project_id","seq");--> statement-breakpoint
CREATE UNIQUE INDEX "reviews_pending_sender_day_uq" ON "reviews" USING btree ("project_id","sender_hash","sender_day") WHERE "reviews"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "reviews_approved_idx" ON "reviews" USING btree ("project_id","created_at" DESC NULLS LAST) WHERE "reviews"."status" = 'approved';--> statement-breakpoint
CREATE INDEX "reviews_retention_idx" ON "reviews" USING btree ("created_at") WHERE "reviews"."anonymised_at" is null;