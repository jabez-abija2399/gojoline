CREATE TABLE "booking_blocks" (
	"project_id" uuid NOT NULL,
	"phone_norm" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "booking_blocks_project_id_phone_norm_pk" PRIMARY KEY("project_id","phone_norm")
);
--> statement-breakpoint
CREATE TABLE "booking_counters" (
	"project_id" uuid PRIMARY KEY NOT NULL,
	"last" integer NOT NULL,
	"refused_on" date,
	"refused" integer DEFAULT 0 NOT NULL,
	"digest_on" date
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
	"cells" smallint[] NOT NULL,
	"held_minutes" integer DEFAULT 0 NOT NULL,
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
	"phone_norm" text,
	"sender_hash" text,
	"note" text,
	"lang" text,
	"expires_at" timestamp with time zone,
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
ALTER TABLE "booking_blocks" ADD CONSTRAINT "booking_blocks_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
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
CREATE INDEX "bookings_requested_expiry_idx" ON "bookings" USING btree ("expires_at") WHERE "bookings"."status" = 'requested';--> statement-breakpoint
CREATE INDEX "bookings_requested_phone_idx" ON "bookings" USING btree ("project_id","phone_norm") WHERE "bookings"."status" = 'requested';--> statement-breakpoint
CREATE INDEX "bookings_requested_sender_idx" ON "bookings" USING btree ("project_id","sender_hash") WHERE "bookings"."status" = 'requested';--> statement-breakpoint
CREATE INDEX "bookings_day_open_idx" ON "bookings" USING btree ("day") WHERE "bookings"."status" in ('requested', 'confirmed');--> statement-breakpoint
CREATE INDEX "bookings_retention_idx" ON "bookings" USING btree ("start_at") WHERE "bookings"."anonymised_at" is null;--> statement-breakpoint
-- A booking request, in one transaction (lib/bookings/db-store.ts). The site's counter row is
-- locked first, so one site's requests run one after the other; inside PL/pgSQL each statement
-- reads what is committed now, so the counts below see every request that went before.
-- Returns 'ok', the new booking's id and the row as JSON (one round trip), or why it was refused: 'blocked' (the owner blocked the
-- phone), 'sender' / 'phone' (too many open requests from this network or phone), 'full' (no
-- room in a cell), 'busy' (unconfirmed requests already hold half the day).
CREATE OR REPLACE FUNCTION gojo_place_booking(
	p_project uuid, p_token text, p_service_key text, p_service jsonb, p_day date, p_start_min int,
	p_start_at timestamptz, p_end_at timestamptz, p_expires_at timestamptz, p_from int, p_to int, p_people int,
	p_capacity int, p_held_cap int, p_sender text, p_phone_norm text, p_max_open int,
	p_name text, p_phone text, p_note text, p_lang text
) RETURNS TABLE (r_code text, r_id uuid, r_row jsonb) LANGUAGE plpgsql AS $$
DECLARE
	v_seq int;
	v_id uuid;
	v_peak int;
	v_held int;
	v_need int := p_people * (p_to - p_from) * 5;
BEGIN
	INSERT INTO booking_counters (project_id, last) VALUES (p_project, 0)
		ON CONFLICT (project_id) DO UPDATE SET last = booking_counters.last;
	IF EXISTS (SELECT 1 FROM booking_blocks b WHERE b.project_id = p_project AND b.phone_norm = p_phone_norm) THEN
		RETURN QUERY SELECT 'blocked'::text, NULL::uuid, NULL::jsonb; RETURN;
	END IF;
	IF (SELECT count(*) FROM bookings b WHERE b.project_id = p_project AND b.status = 'requested' AND b.sender_hash = p_sender) >= p_max_open THEN
		RETURN QUERY SELECT 'sender'::text, NULL::uuid, NULL::jsonb; RETURN;
	END IF;
	IF (SELECT count(*) FROM bookings b WHERE b.project_id = p_project AND b.status = 'requested' AND b.phone_norm = p_phone_norm) >= p_max_open THEN
		RETURN QUERY SELECT 'phone'::text, NULL::uuid, NULL::jsonb; RETURN;
	END IF;
	INSERT INTO booking_load (project_id, day, cells) VALUES (p_project, p_day, array_fill(0::smallint, ARRAY[288])) ON CONFLICT DO NOTHING;
	SELECT coalesce((SELECT max(c) FROM unnest(l.cells[p_from + 1:p_to]) AS c), 0), l.held_minutes INTO v_peak, v_held
		FROM booking_load l WHERE l.project_id = p_project AND l.day = p_day FOR UPDATE;
	IF v_peak + p_people > p_capacity THEN
		RETURN QUERY SELECT 'full'::text, NULL::uuid, NULL::jsonb; RETURN;
	END IF;
	IF v_held + v_need > p_held_cap THEN
		RETURN QUERY SELECT 'busy'::text, NULL::uuid, NULL::jsonb; RETURN;
	END IF;
	UPDATE booking_load l SET
		cells = (SELECT array_agg(CASE WHEN x.i > p_from AND x.i <= p_to THEN (x.v + p_people)::smallint ELSE x.v END ORDER BY x.i) FROM unnest(l.cells) WITH ORDINALITY AS x(v, i)),
		held_minutes = l.held_minutes + v_need
		WHERE l.project_id = p_project AND l.day = p_day;
	UPDATE booking_counters c SET last = c.last + 1 WHERE c.project_id = p_project RETURNING c.last INTO v_seq;
	INSERT INTO bookings (project_id, seq, token_hash, service_key, service, day, start_min, start_at, end_at, expires_at, cell_from, cell_to, people, customer_name, customer_phone, phone_norm, sender_hash, note, lang)
		VALUES (p_project, v_seq, p_token, p_service_key, p_service, p_day, p_start_min, p_start_at, p_end_at, p_expires_at, p_from, p_to, p_people, p_name, p_phone, p_phone_norm, p_sender, p_note, p_lang)
		RETURNING id INTO v_id;
	INSERT INTO booking_events (booking_id, actor, kind, from_status, to_status) VALUES (v_id, 'customer', 'requested', NULL, 'requested');
	RETURN QUERY SELECT 'ok'::text, v_id, (SELECT to_jsonb(b) FROM bookings b WHERE b.id = v_id);
END
$$;
