CREATE TABLE "case_counter" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"school_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"type" text NOT NULL,
	"last_number" integer NOT NULL,
	CONSTRAINT "case_counter_school_scope_key" UNIQUE("school_id","id"),
	CONSTRAINT "case_counter_type_unique" UNIQUE("school_id","type"),
	CONSTRAINT "case_counter_type_valid" CHECK (type in ('deviation'))
);
--> statement-breakpoint
ALTER TABLE "case_counter" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "case_event" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"school_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"case_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"actor_kind" text NOT NULL,
	"actor_member_id" uuid,
	"section_key" text,
	"reason" text,
	"body" jsonb,
	"corrects_event_id" uuid,
	"redacted_at" timestamp with time zone,
	"redacted_by_member_id" uuid,
	"redaction_reason" text,
	CONSTRAINT "case_event_school_scope_key" UNIQUE("school_id","id"),
	CONSTRAINT "case_event_kind_valid" CHECK (kind in ('created', 'step_changed', 'closed', 'cancelled', 'reopened', 'title_changed', 'severity_changed', 'owner_changed', 'class_changed', 'due_set', 'due_changed', 'note_added', 'entry_added', 'section_saved', 'person_added', 'person_removed')),
	CONSTRAINT "case_event_actor_kind_valid" CHECK (actor_kind in ('member', 'system')),
	CONSTRAINT "case_event_actor_matches_kind" CHECK ((actor_kind = 'member') = (actor_member_id is not null)),
	CONSTRAINT "case_event_reason_length" CHECK (reason is null or char_length(btrim(reason)) between 1 and 1000),
	CONSTRAINT "case_event_redaction_reason_length" CHECK (redaction_reason is null or char_length(btrim(redaction_reason)) between 1 and 1000),
	CONSTRAINT "case_event_body_object" CHECK (body is null or (jsonb_typeof(body) = 'object' and octet_length(body::text) <= 65536))
);
--> statement-breakpoint
ALTER TABLE "case_event" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "case_file" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"school_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"type" text NOT NULL,
	"number" integer NOT NULL,
	"title" text NOT NULL,
	"stage" text NOT NULL,
	"step" text NOT NULL,
	"severity" text,
	"owner_member_id" uuid NOT NULL,
	"class_code" text,
	"due_on" date,
	"closed_at" timestamp with time zone,
	CONSTRAINT "case_file_school_scope_key" UNIQUE("school_id","id"),
	CONSTRAINT "case_file_number_unique" UNIQUE("school_id","type","number"),
	CONSTRAINT "case_file_type_valid" CHECK (type in ('deviation')),
	CONSTRAINT "case_file_stage_valid" CHECK (stage in ('new', 'in_progress', 'closed', 'cancelled')),
	CONSTRAINT "case_file_severity_valid" CHECK (severity in ('low', 'medium', 'high', 'critical')),
	CONSTRAINT "case_file_type_step" CHECK ((type, step, stage) in (('deviation', 'reported', 'new'), ('deviation', 'handling', 'in_progress'), ('deviation', 'closed', 'closed'), ('deviation', 'cancelled', 'cancelled'))),
	CONSTRAINT "case_file_title_length" CHECK (char_length(btrim(title)) between 1 and 200),
	CONSTRAINT "case_file_closed_at_matches_stage" CHECK ((stage in ('closed', 'cancelled')) = (closed_at is not null))
);
--> statement-breakpoint
ALTER TABLE "case_file" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "case_person" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"school_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"case_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"role" text NOT NULL,
	CONSTRAINT "case_person_school_scope_key" UNIQUE("school_id","id"),
	CONSTRAINT "case_person_unique" UNIQUE("school_id","case_id","member_id","role"),
	CONSTRAINT "case_person_role_valid" CHECK (role in ('reporter', 'affected', 'participant', 'observer', 'observed'))
);
--> statement-breakpoint
ALTER TABLE "case_person" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "case_counter" ADD CONSTRAINT "case_counter_school_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_event" ADD CONSTRAINT "case_event_school_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_event" ADD CONSTRAINT "case_event_case_fk" FOREIGN KEY ("school_id","case_id") REFERENCES "public"."case_file"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_event" ADD CONSTRAINT "case_event_actor_fk" FOREIGN KEY ("school_id","actor_member_id") REFERENCES "public"."member"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_event" ADD CONSTRAINT "case_event_redacted_by_fk" FOREIGN KEY ("school_id","redacted_by_member_id") REFERENCES "public"."member"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_event" ADD CONSTRAINT "case_event_corrects_fk" FOREIGN KEY ("school_id","corrects_event_id") REFERENCES "public"."case_event"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_file" ADD CONSTRAINT "case_file_school_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_file" ADD CONSTRAINT "case_file_owner_fk" FOREIGN KEY ("school_id","owner_member_id") REFERENCES "public"."member"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_file" ADD CONSTRAINT "case_file_class_fk" FOREIGN KEY ("class_code") REFERENCES "public"."licence_class"("code") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_person" ADD CONSTRAINT "case_person_school_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_person" ADD CONSTRAINT "case_person_case_fk" FOREIGN KEY ("school_id","case_id") REFERENCES "public"."case_file"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_person" ADD CONSTRAINT "case_person_member_fk" FOREIGN KEY ("school_id","member_id") REFERENCES "public"."member"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "case_event_timeline_idx" ON "case_event" USING btree ("school_id","case_id","created_at","id");--> statement-breakpoint
CREATE INDEX "case_file_stage_due_idx" ON "case_file" USING btree ("school_id","stage","due_on");--> statement-breakpoint
CREATE INDEX "case_file_open_owner_idx" ON "case_file" USING btree ("school_id","owner_member_id") WHERE stage in ('new', 'in_progress');--> statement-breakpoint
CREATE INDEX "case_person_member_idx" ON "case_person" USING btree ("school_id","member_id");--> statement-breakpoint
CREATE POLICY "case_counter_app_all" ON "case_counter" AS PERMISSIVE FOR ALL TO "gront_lys_app" USING (school_id = app_school_id()) WITH CHECK (school_id = app_school_id());--> statement-breakpoint
CREATE POLICY "case_counter_app_open_insert" ON "case_counter" AS RESTRICTIVE FOR INSERT TO "gront_lys_app" WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "case_counter_app_open_update" ON "case_counter" AS RESTRICTIVE FOR UPDATE TO "gront_lys_app" USING (not app_school_is_closed()) WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "case_counter_app_open_delete" ON "case_counter" AS RESTRICTIVE FOR DELETE TO "gront_lys_app" USING (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "case_event_app_all" ON "case_event" AS PERMISSIVE FOR ALL TO "gront_lys_app" USING (school_id = app_school_id()) WITH CHECK (school_id = app_school_id());--> statement-breakpoint
CREATE POLICY "case_event_app_open_insert" ON "case_event" AS RESTRICTIVE FOR INSERT TO "gront_lys_app" WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "case_event_app_open_update" ON "case_event" AS RESTRICTIVE FOR UPDATE TO "gront_lys_app" USING (not app_school_is_closed()) WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "case_event_app_open_delete" ON "case_event" AS RESTRICTIVE FOR DELETE TO "gront_lys_app" USING (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "case_file_app_all" ON "case_file" AS PERMISSIVE FOR ALL TO "gront_lys_app" USING (school_id = app_school_id()) WITH CHECK (school_id = app_school_id());--> statement-breakpoint
CREATE POLICY "case_file_app_open_insert" ON "case_file" AS RESTRICTIVE FOR INSERT TO "gront_lys_app" WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "case_file_app_open_update" ON "case_file" AS RESTRICTIVE FOR UPDATE TO "gront_lys_app" USING (not app_school_is_closed()) WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "case_file_app_open_delete" ON "case_file" AS RESTRICTIVE FOR DELETE TO "gront_lys_app" USING (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "case_person_app_all" ON "case_person" AS PERMISSIVE FOR ALL TO "gront_lys_app" USING (school_id = app_school_id()) WITH CHECK (school_id = app_school_id());--> statement-breakpoint
CREATE POLICY "case_person_app_open_insert" ON "case_person" AS RESTRICTIVE FOR INSERT TO "gront_lys_app" WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "case_person_app_open_update" ON "case_person" AS RESTRICTIVE FOR UPDATE TO "gront_lys_app" USING (not app_school_is_closed()) WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "case_person_app_open_delete" ON "case_person" AS RESTRICTIVE FOR DELETE TO "gront_lys_app" USING (not app_school_is_closed());--> statement-breakpoint
ALTER TABLE "case_file" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "case_counter" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "case_event" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "case_person" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER case_file_touch BEFORE UPDATE ON "case_file"
  FOR EACH ROW EXECUTE FUNCTION app_touch_row();
--> statement-breakpoint
CREATE TRIGGER case_counter_touch BEFORE UPDATE ON "case_counter"
  FOR EACH ROW EXECUTE FUNCTION app_touch_row();
--> statement-breakpoint
CREATE TRIGGER case_event_touch BEFORE UPDATE ON "case_event"
  FOR EACH ROW EXECUTE FUNCTION app_touch_row();
--> statement-breakpoint
CREATE TRIGGER case_person_touch BEFORE UPDATE ON "case_person"
  FOR EACH ROW EXECUTE FUNCTION app_touch_row();
--> statement-breakpoint
-- The timeline is never changed, on every role, the owner included. The redaction migration
-- narrows this to "exactly a redaction"; a DELETE is kept out by grants (the purge is the owner).
CREATE OR REPLACE FUNCTION case_event_append_only() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  RAISE EXCEPTION 'case_event_append_only: timeline events are never changed'
    USING ERRCODE = 'check_violation', CONSTRAINT = 'case_event_append_only', TABLE = 'case_event';
END
$$;
--> statement-breakpoint
CREATE TRIGGER case_event_append_only BEFORE UPDATE ON "case_event"
  FOR EACH ROW EXECUTE FUNCTION case_event_append_only();
--> statement-breakpoint
GRANT SELECT, INSERT ON "case_file" TO gront_lys_app;
--> statement-breakpoint
GRANT UPDATE (title, stage, step, severity, owner_member_id, class_code, due_on, closed_at)
  ON "case_file" TO gront_lys_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON "case_counter" TO gront_lys_app;
--> statement-breakpoint
GRANT UPDATE (last_number) ON "case_counter" TO gront_lys_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON "case_event" TO gront_lys_app;
--> statement-breakpoint
-- The only case table the app role deletes from; each removal writes a person_removed event.
GRANT SELECT, INSERT, DELETE ON "case_person" TO gront_lys_app;
