CREATE TABLE "custom_section_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"section_id" text NOT NULL,
	"section_name" text,
	"attempt" integer NOT NULL,
	"stage" text NOT NULL,
	"ok" boolean NOT NULL,
	"outcome" text,
	"problems" text,
	"model" text NOT NULL,
	"input_tokens" integer NOT NULL,
	"output_tokens" integer NOT NULL,
	"cache_read_tokens" integer NOT NULL,
	"cache_write_tokens" integer NOT NULL,
	"cost_nano_usd" bigint NOT NULL,
	"code_bytes" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "custom_section_attempts" ADD CONSTRAINT "custom_section_attempts_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "custom_section_attempts_created_idx" ON "custom_section_attempts" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "custom_section_attempts_project_idx" ON "custom_section_attempts" USING btree ("project_id","section_id");