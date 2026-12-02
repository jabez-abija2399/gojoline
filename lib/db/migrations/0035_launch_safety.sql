CREATE TABLE "newsletter_signups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"site_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"owner_id" text NOT NULL,
	"form_key" text NOT NULL,
	"email" text NOT NULL,
	"lang" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"confirm_hash" text NOT NULL,
	"unsubscribe_hash" text NOT NULL,
	"submission_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"confirmed_at" timestamp with time zone,
	CONSTRAINT "newsletter_signups_confirm_hash_unique" UNIQUE("confirm_hash"),
	CONSTRAINT "newsletter_signups_unsubscribe_hash_unique" UNIQUE("unsubscribe_hash")
);
--> statement-breakpoint
ALTER TABLE "project_versions" ADD COLUMN "published_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "telegram_link_codes" ADD COLUMN "admin" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "telegram_links" ADD COLUMN "admin_alerts" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "newsletter_signups" ADD CONSTRAINT "newsletter_signups_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "newsletter_signups" ADD CONSTRAINT "newsletter_signups_submission_id_form_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."form_submissions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "newsletter_signups_address_uq" ON "newsletter_signups" USING btree ("site_id","form_key","email");--> statement-breakpoint
CREATE INDEX "newsletter_signups_pending_idx" ON "newsletter_signups" USING btree ("status","created_at");--> statement-breakpoint
-- The versions live today count as published (earlier publishes were not recorded).
UPDATE "project_versions" AS v SET "published_at" = coalesce(s."published_at", now()) FROM "sites" AS s WHERE s."project_id" = v."project_id" AND s."published_version" = v."number";
