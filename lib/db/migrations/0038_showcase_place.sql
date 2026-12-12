ALTER TABLE "site_showcase" ADD COLUMN "place" text;--> statement-breakpoint
ALTER TABLE "site_showcase" ADD COLUMN "own_photo" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "site_showcase" ADD COLUMN "locale" text;--> statement-breakpoint
ALTER TABLE "sites" ADD COLUMN "place_consent_at" timestamp with time zone;