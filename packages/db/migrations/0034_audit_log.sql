CREATE TABLE "audit_event" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"school_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"actor_member_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"subject_member_id" uuid,
	"session_id" uuid NOT NULL,
	CONSTRAINT "audit_event_school_scope_key" UNIQUE("school_id","id"),
	CONSTRAINT "audit_event_kind_valid" CHECK (kind in ('school_opened', 'audit_log_viewed', 'teacher_card_viewed')),
	CONSTRAINT "audit_event_subject_by_kind" CHECK ((subject_member_id is not null) = (kind = 'teacher_card_viewed'))
);
--> statement-breakpoint
ALTER TABLE "audit_event" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_school_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_actor_fk" FOREIGN KEY ("school_id","actor_member_id") REFERENCES "public"."member"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_subject_fk" FOREIGN KEY ("school_id","subject_member_id") REFERENCES "public"."member"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "audit_event_read_once" ON "audit_event" USING btree ("school_id","session_id","kind",coalesce("subject_member_id", '00000000-0000-0000-0000-000000000000'::uuid));--> statement-breakpoint
CREATE INDEX "audit_event_school_idx" ON "audit_event" USING btree ("school_id","created_at");--> statement-breakpoint
CREATE INDEX "case_event_school_idx" ON "case_event" USING btree ("school_id","created_at");--> statement-breakpoint
CREATE INDEX "member_event_school_idx" ON "member_event" USING btree ("school_id","created_at");--> statement-breakpoint
CREATE INDEX "platform_event_school_idx" ON "platform_event" USING btree ("school_id","created_at");--> statement-breakpoint
CREATE POLICY "platform_event_app_leader_select" ON "platform_event" AS PERMISSIVE FOR SELECT TO "gront_lys_app" USING (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "audit_event_app_all" ON "audit_event" AS PERMISSIVE FOR ALL TO "gront_lys_app" USING (school_id = app_school_id()) WITH CHECK (school_id = app_school_id());--> statement-breakpoint
CREATE POLICY "audit_event_app_open_insert" ON "audit_event" AS RESTRICTIVE FOR INSERT TO "gront_lys_app" WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "audit_event_app_open_update" ON "audit_event" AS RESTRICTIVE FOR UPDATE TO "gront_lys_app" USING (not app_school_is_closed()) WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "audit_event_app_open_delete" ON "audit_event" AS RESTRICTIVE FOR DELETE TO "gront_lys_app" USING (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "audit_event_app_leader_select" ON "audit_event" AS RESTRICTIVE FOR SELECT TO "gront_lys_app" USING (app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "audit_event_app_own_insert" ON "audit_event" AS RESTRICTIVE FOR INSERT TO "gront_lys_app" WITH CHECK (exists (select 1 from member m where m.school_id = audit_event.school_id and m.id = audit_event.actor_member_id and m.user_id = app_user_id()));--> statement-breakpoint
-- Hand written below (spec 0016). FORCE is defence in depth, as on every RLS table.
ALTER TABLE "audit_event" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- The guard wants it on every school table, though nothing updates a row.
CREATE TRIGGER audit_event_touch BEFORE UPDATE ON "audit_event"
  FOR EACH ROW EXECUTE FUNCTION app_touch_row();
--> statement-breakpoint
-- Append only: the app role reads (the leader) and inserts (its own reads). Nothing for the
-- platform role.
GRANT SELECT, INSERT ON "audit_event" TO gront_lys_app;
--> statement-breakpoint
-- No role changes a row. Only the table's owner deletes: in a transaction that set app.purge to
-- on (the purge of a closed school, audit_event before member), or to retention for a row older
-- than five years (prune_audit_log). The cutoff is the database clock, never a caller's.
CREATE OR REPLACE FUNCTION audit_event_append_only() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND current_user = (select pg_get_userbyid(c.relowner) from pg_class c where c.oid = TG_RELID)
    AND (current_setting('app.purge', true) = 'on'
      OR (current_setting('app.purge', true) = 'retention' AND OLD.created_at < now() - interval '5 years')) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'audit_event_append_only: audit events are never changed or deleted'
    USING ERRCODE = 'check_violation', CONSTRAINT = 'audit_event_append_only', TABLE = 'audit_event';
END
$$;
--> statement-breakpoint
CREATE TRIGGER audit_event_append_only BEFORE UPDATE OR DELETE ON "audit_event"
  FOR EACH ROW EXECUTE FUNCTION audit_event_append_only();
--> statement-breakpoint
-- The same retention exception for the member and school logs (migrations 0018 and 0020).
CREATE OR REPLACE FUNCTION member_event_append_only() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND current_user = (select pg_get_userbyid(c.relowner) from pg_class c where c.oid = TG_RELID)
    AND (current_setting('app.purge', true) = 'on'
      OR (current_setting('app.purge', true) = 'retention' AND OLD.created_at < now() - interval '5 years')) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'member_event_append_only: member events are never changed or deleted'
    USING ERRCODE = 'check_violation', CONSTRAINT = 'member_event_append_only', TABLE = 'member_event';
END
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION school_event_append_only() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND current_user = (select pg_get_userbyid(c.relowner) from pg_class c where c.oid = TG_RELID)
    AND (current_setting('app.purge', true) = 'on'
      OR (current_setting('app.purge', true) = 'retention' AND OLD.created_at < now() - interval '5 years')) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'school_event_append_only: school events are never changed or deleted'
    USING ERRCODE = 'check_violation', CONSTRAINT = 'school_event_append_only', TABLE = 'school_event';
END
$$;
--> statement-breakpoint
-- Only retention for the platform log: it still refuses app.purge = on, so its rows outlive a
-- closed school's purge (spec 0008).
CREATE OR REPLACE FUNCTION platform_event_append_only() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND current_user = (select pg_get_userbyid(c.relowner) from pg_class c where c.oid = TG_RELID)
    AND current_setting('app.purge', true) = 'retention'
    AND OLD.created_at < now() - interval '5 years' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'platform_event_append_only: platform events are never changed or deleted'
    USING ERRCODE = 'check_violation', CONSTRAINT = 'platform_event_append_only', TABLE = 'platform_event';
END
$$;
--> statement-breakpoint
-- The school log reads the open school's support actions as its active faglig leder
-- (platform_event_app_leader_select), and never who in support did it (AC-7).
GRANT SELECT (id, kind, school_id, member_id, created_at) ON "platform_event" TO gront_lys_app;
--> statement-breakpoint
-- Retention (AC-9): the nightly cleanup deletes every log row older than five years. The cutoff is
-- the database's own clock, so no caller can move it, and the triggers above refuse a younger row
-- anyway. Owned by the owner of the four tables, executable by the platform role only.
CREATE OR REPLACE FUNCTION prune_audit_log()
  RETURNS TABLE (table_name text, deleted bigint)
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
DECLARE
  cutoff timestamptz := now() - interval '5 years';
  n bigint;
BEGIN
  PERFORM set_config('app.purge', 'retention', true);
  DELETE FROM member_event WHERE created_at < cutoff;
  GET DIAGNOSTICS n = ROW_COUNT;
  table_name := 'member_event'; deleted := n; RETURN NEXT;
  DELETE FROM school_event WHERE created_at < cutoff;
  GET DIAGNOSTICS n = ROW_COUNT;
  table_name := 'school_event'; deleted := n; RETURN NEXT;
  DELETE FROM audit_event WHERE created_at < cutoff;
  GET DIAGNOSTICS n = ROW_COUNT;
  table_name := 'audit_event'; deleted := n; RETURN NEXT;
  DELETE FROM platform_event WHERE created_at < cutoff;
  GET DIAGNOSTICS n = ROW_COUNT;
  table_name := 'platform_event'; deleted := n; RETURN NEXT;
  PERFORM set_config('app.purge', '', true);
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION prune_audit_log() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION prune_audit_log() TO gront_lys_platform;
