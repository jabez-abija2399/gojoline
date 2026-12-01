CREATE TABLE "custom_section_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"owner_id" text NOT NULL,
	"slug" text NOT NULL,
	"hash" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"sections" jsonb NOT NULL,
	"preview" jsonb NOT NULL,
	"note" text,
	"reviewed_by" text,
	"reviewed_at" timestamp with time zone,
	"notified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "custom_section_reviews" ADD CONSTRAINT "custom_section_reviews_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "custom_section_reviews_project_hash_uq" ON "custom_section_reviews" USING btree ("project_id","hash");--> statement-breakpoint
CREATE INDEX "custom_section_reviews_status_idx" ON "custom_section_reviews" USING btree ("status","created_at");