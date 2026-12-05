CREATE TABLE "site_claims" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"site_id" uuid NOT NULL,
	"name" text NOT NULL,
	"phone" text NOT NULL,
	"note" text,
	"lang" text NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sites" ADD COLUMN "demo_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "site_claims" ADD CONSTRAINT "site_claims_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "site_claims_site_idx" ON "site_claims" USING btree ("site_id","created_at");--> statement-breakpoint
CREATE INDEX "site_claims_new_idx" ON "site_claims" USING btree ("created_at") WHERE "site_claims"."status" = 'new';--> statement-breakpoint
CREATE INDEX "sites_demo_idx" ON "sites" USING btree ("demo_until") WHERE "sites"."demo_until" is not null;