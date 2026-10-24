CREATE TABLE "change_notice" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"school_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"kind" text NOT NULL,
	"actor_member_id" uuid NOT NULL,
	"state" jsonb NOT NULL,
	"lines" jsonb NOT NULL,
	CONSTRAINT "change_notice_school_scope_key" UNIQUE("school_id","id"),
	CONSTRAINT "change_notice_kind_valid" CHECK (kind in ('baseline', 'sent'))
);
--> statement-breakpoint
ALTER TABLE "change_notice" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "change_notice_entry" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"school_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"kind" text NOT NULL,
	"actor_member_id" uuid NOT NULL,
	"notice_id" uuid,
	"topic" text,
	"happened_on" date,
	"line_key" text,
	"line" jsonb,
	"text" text NOT NULL,
	CONSTRAINT "change_notice_entry_school_scope_key" UNIQUE("school_id","id"),
	CONSTRAINT "change_notice_entry_kind_valid" CHECK (kind in ('manual', 'dismissal')),
	CONSTRAINT "change_notice_entry_topic_valid" CHECK (topic is null or topic in ('owner_changed', 'school_closing', 'opening_hours_changed', 'other')),
	CONSTRAINT "change_notice_entry_fields_by_kind" CHECK ((kind = 'manual') = (topic is not null and happened_on is not null)
          and (kind = 'dismissal') = (line_key is not null and line is not null)),
	CONSTRAINT "change_notice_entry_line_key_length" CHECK (length(line_key) between 1 and 120),
	CONSTRAINT "change_notice_entry_text_length" CHECK (length(text) between 1 and 500)
);
--> statement-breakpoint
ALTER TABLE "change_notice_entry" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "audit_event" DROP CONSTRAINT "audit_event_kind_valid";--> statement-breakpoint
ALTER TABLE "audit_event" DROP CONSTRAINT "audit_event_subject_by_kind";--> statement-breakpoint
ALTER TABLE "school_event" DROP CONSTRAINT "school_event_kind_valid";--> statement-breakpoint
DROP INDEX "audit_event_read_once";--> statement-breakpoint
ALTER TABLE "audit_event" ADD COLUMN "subject_change_notice_id" uuid;--> statement-breakpoint
ALTER TABLE "change_notice" ADD CONSTRAINT "change_notice_school_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "change_notice" ADD CONSTRAINT "change_notice_actor_fk" FOREIGN KEY ("school_id","actor_member_id") REFERENCES "public"."member"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "change_notice_entry" ADD CONSTRAINT "change_notice_entry_school_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "change_notice_entry" ADD CONSTRAINT "change_notice_entry_actor_fk" FOREIGN KEY ("school_id","actor_member_id") REFERENCES "public"."member"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "change_notice_entry" ADD CONSTRAINT "change_notice_entry_notice_fk" FOREIGN KEY ("school_id","notice_id") REFERENCES "public"."change_notice"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "change_notice_school_idx" ON "change_notice" USING btree ("school_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "change_notice_one_baseline" ON "change_notice" USING btree ("school_id") WHERE kind = 'baseline';--> statement-breakpoint
CREATE INDEX "change_notice_entry_notice_idx" ON "change_notice_entry" USING btree ("school_id","notice_id");--> statement-breakpoint
CREATE UNIQUE INDEX "change_notice_entry_pending_line" ON "change_notice_entry" USING btree ("school_id","line_key") WHERE notice_id is null and kind = 'dismissal';--> statement-breakpoint
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_change_notice_fk" FOREIGN KEY ("school_id","subject_change_notice_id") REFERENCES "public"."change_notice"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "audit_event_read_once" ON "audit_event" USING btree ("school_id","session_id","kind",coalesce("subject_member_id", '00000000-0000-0000-0000-000000000000'::uuid)) WHERE kind not in ('plan_printed', 'case_printed', 'approvals_printed', 'change_notice_printed');--> statement-breakpoint
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_kind_valid" CHECK (kind in ('school_opened', 'audit_log_viewed', 'teacher_card_viewed', 'plan_printed', 'case_printed', 'approvals_printed', 'change_notice_printed'));--> statement-breakpoint
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_subject_by_kind" CHECK ((subject_member_id is not null) = (kind = 'teacher_card_viewed')
          and (subject_plan_id is not null) = (kind = 'plan_printed')
          and (subject_case_id is not null) = (kind = 'case_printed')
          and (with_notes is not null) = (kind = 'case_printed')
          and (subject_change_notice_id is null or kind = 'change_notice_printed'));--> statement-breakpoint
ALTER TABLE "school_event" ADD CONSTRAINT "school_event_kind_valid" CHECK (kind in ('legal_name_changed', 'org_number_changed', 'place_of_business_changed', 'change_notice_started', 'change_notice_sent', 'change_line_dismissed', 'change_line_restored', 'change_entry_added', 'change_entry_removed'));--> statement-breakpoint
CREATE POLICY "change_notice_app_select" ON "change_notice" AS PERMISSIVE FOR SELECT TO "gront_lys_app" USING (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "change_notice_app_insert" ON "change_notice" AS PERMISSIVE FOR INSERT TO "gront_lys_app" WITH CHECK (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "change_notice_app_open_insert" ON "change_notice" AS RESTRICTIVE FOR INSERT TO "gront_lys_app" WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "change_notice_app_open_update" ON "change_notice" AS RESTRICTIVE FOR UPDATE TO "gront_lys_app" USING (not app_school_is_closed()) WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "change_notice_app_open_delete" ON "change_notice" AS RESTRICTIVE FOR DELETE TO "gront_lys_app" USING (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "change_notice_entry_app_select" ON "change_notice_entry" AS PERMISSIVE FOR SELECT TO "gront_lys_app" USING (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "change_notice_entry_app_insert" ON "change_notice_entry" AS PERMISSIVE FOR INSERT TO "gront_lys_app" WITH CHECK (school_id = app_school_id() and app_actor_is_faglig_leder() and notice_id is null);--> statement-breakpoint
CREATE POLICY "change_notice_entry_app_update" ON "change_notice_entry" AS PERMISSIVE FOR UPDATE TO "gront_lys_app" USING (school_id = app_school_id() and app_actor_is_faglig_leder() and notice_id is null) WITH CHECK (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "change_notice_entry_app_delete" ON "change_notice_entry" AS PERMISSIVE FOR DELETE TO "gront_lys_app" USING (school_id = app_school_id() and app_actor_is_faglig_leder() and notice_id is null);--> statement-breakpoint
CREATE POLICY "change_notice_entry_app_open_insert" ON "change_notice_entry" AS RESTRICTIVE FOR INSERT TO "gront_lys_app" WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "change_notice_entry_app_open_update" ON "change_notice_entry" AS RESTRICTIVE FOR UPDATE TO "gront_lys_app" USING (not app_school_is_closed()) WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "change_notice_entry_app_open_delete" ON "change_notice_entry" AS RESTRICTIVE FOR DELETE TO "gront_lys_app" USING (not app_school_is_closed());--> statement-breakpoint
-- Hand written below (spec 0038). FORCE is defence in depth, as on every RLS table.
ALTER TABLE "change_notice" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "change_notice_entry" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER change_notice_touch BEFORE UPDATE ON "change_notice"
  FOR EACH ROW EXECUTE FUNCTION app_touch_row();
--> statement-breakpoint
CREATE TRIGGER change_notice_entry_touch BEFORE UPDATE ON "change_notice_entry"
  FOR EACH ROW EXECUTE FUNCTION app_touch_row();
--> statement-breakpoint
-- The leader reads and adds letters (the policies above). An entry is attached to a letter by an
-- UPDATE of notice_id, and deleted only while pending (the policies and the guard below).
GRANT SELECT, INSERT ON "change_notice" TO gront_lys_app;
--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON "change_notice_entry" TO gront_lys_app;
--> statement-breakpoint
GRANT UPDATE (notice_id) ON "change_notice_entry" TO gront_lys_app;
--> statement-breakpoint
-- AC-15: no role changes a letter. Only the owner deletes: the purge of a closed school
-- (app.purge on) or retention (prune_audit_log, which keeps the newest letter).
CREATE OR REPLACE FUNCTION change_notice_append_only() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND current_user = (select pg_get_userbyid(c.relowner) from pg_class c where c.oid = TG_RELID)
    AND (current_setting('app.purge', true) = 'on'
      OR (current_setting('app.purge', true) = 'retention' AND OLD.created_at < now() - interval '5 years')) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'change_notice_append_only: change notices are never changed or deleted'
    USING ERRCODE = 'check_violation', CONSTRAINT = 'change_notice_append_only', TABLE = 'change_notice';
END
$$;
--> statement-breakpoint
CREATE TRIGGER change_notice_append_only BEFORE UPDATE OR DELETE ON "change_notice"
  FOR EACH ROW EXECUTE FUNCTION change_notice_append_only();
--> statement-breakpoint
-- AC-15: a pending entry may be attached to a letter (notice_id from null, nothing else) or
-- deleted; an attached one never changes again, except the owner's purge and retention.
CREATE OR REPLACE FUNCTION change_notice_entry_guard() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.notice_id IS NULL AND NEW.notice_id IS NOT NULL
      AND (to_jsonb(NEW) - array['notice_id', 'updated_at', 'version'])
        = (to_jsonb(OLD) - array['notice_id', 'updated_at', 'version']) THEN
      RETURN NEW;
    END IF;
  ELSIF OLD.notice_id IS NULL
    OR (current_user = (select pg_get_userbyid(c.relowner) from pg_class c where c.oid = TG_RELID)
      AND current_setting('app.purge', true) IN ('on', 'retention')) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'change_notice_entry_guard: an entry on a sent letter never changes'
    USING ERRCODE = 'check_violation', CONSTRAINT = 'change_notice_entry_guard', TABLE = 'change_notice_entry';
END
$$;
--> statement-breakpoint
CREATE TRIGGER change_notice_entry_guard BEFORE UPDATE OR DELETE ON "change_notice_entry"
  FOR EACH ROW EXECUTE FUNCTION change_notice_entry_guard();
--> statement-breakpoint
-- Spec 0038, AC-20: the letter is a printout, kept five years like the others.
CREATE OR REPLACE FUNCTION audit_event_append_only() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND current_user = (select pg_get_userbyid(c.relowner) from pg_class c where c.oid = TG_RELID)
    AND (current_setting('app.purge', true) = 'on'
      OR (current_setting('app.purge', true) = 'retention' AND OLD.created_at < now() - CASE
        WHEN OLD.kind IN ('plan_printed', 'case_printed', 'approvals_printed', 'change_notice_printed') THEN interval '5 years'
        ELSE interval '1 year' END)) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'audit_event_append_only: audit events are never changed or deleted'
    USING ERRCODE = 'check_violation', CONSTRAINT = 'audit_event_append_only', TABLE = 'audit_event';
END
$$;
--> statement-breakpoint
-- AC-17: letters older than five years go, their entries first, but never a school's newest
-- letter (the state the next one compares with) or one a kept printout still names. Replacing the
-- body keeps the owner, the revoke from PUBLIC and the platform role's grant.
CREATE OR REPLACE FUNCTION prune_audit_log()
  RETURNS TABLE (table_name text, deleted bigint)
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
DECLARE
  changes timestamptz := now() - interval '5 years';
  reads timestamptz := now() - interval '1 year';
  n bigint;
BEGIN
  PERFORM set_config('app.purge', 'retention', true);
  DELETE FROM member_event WHERE created_at < changes;
  GET DIAGNOSTICS n = ROW_COUNT;
  table_name := 'member_event'; deleted := n; RETURN NEXT;
  DELETE FROM school_event WHERE created_at < changes;
  GET DIAGNOSTICS n = ROW_COUNT;
  table_name := 'school_event'; deleted := n; RETURN NEXT;
  DELETE FROM audit_event
    WHERE created_at < CASE
      WHEN kind IN ('plan_printed', 'case_printed', 'approvals_printed', 'change_notice_printed') THEN changes
      ELSE reads END;
  GET DIAGNOSTICS n = ROW_COUNT;
  table_name := 'audit_event'; deleted := n; RETURN NEXT;
  DELETE FROM platform_event WHERE created_at < changes;
  GET DIAGNOSTICS n = ROW_COUNT;
  table_name := 'platform_event'; deleted := n; RETURN NEXT;
  DELETE FROM change_notice_entry e
    WHERE e.notice_id IN (SELECT c.id FROM change_notice c
      WHERE c.school_id = e.school_id AND c.created_at < changes
        AND EXISTS (SELECT 1 FROM change_notice newer
          WHERE newer.school_id = c.school_id AND newer.created_at > c.created_at)
        AND NOT EXISTS (SELECT 1 FROM audit_event a
          WHERE a.school_id = c.school_id AND a.subject_change_notice_id = c.id));
  GET DIAGNOSTICS n = ROW_COUNT;
  table_name := 'change_notice_entry'; deleted := n; RETURN NEXT;
  DELETE FROM change_notice c
    WHERE c.created_at < changes
      AND EXISTS (SELECT 1 FROM change_notice newer
        WHERE newer.school_id = c.school_id AND newer.created_at > c.created_at)
      AND NOT EXISTS (SELECT 1 FROM audit_event a
        WHERE a.school_id = c.school_id AND a.subject_change_notice_id = c.id);
  GET DIAGNOSTICS n = ROW_COUNT;
  table_name := 'change_notice'; deleted := n; RETURN NEXT;
  PERFORM set_config('app.purge', '', true);
END
$$;
