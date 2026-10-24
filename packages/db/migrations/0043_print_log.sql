ALTER TABLE "audit_event" DROP CONSTRAINT "audit_event_kind_valid";--> statement-breakpoint
ALTER TABLE "audit_event" DROP CONSTRAINT "audit_event_subject_by_kind";--> statement-breakpoint
DROP INDEX "audit_event_read_once";--> statement-breakpoint
ALTER TABLE "audit_event" ADD COLUMN "subject_plan_id" uuid;--> statement-breakpoint
ALTER TABLE "audit_event" ADD COLUMN "subject_case_id" uuid;--> statement-breakpoint
ALTER TABLE "audit_event" ADD COLUMN "with_notes" boolean;--> statement-breakpoint
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_plan_fk" FOREIGN KEY ("school_id","subject_plan_id") REFERENCES "public"."annual_plan"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_case_fk" FOREIGN KEY ("school_id","subject_case_id") REFERENCES "public"."case_file"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "audit_event_read_once" ON "audit_event" USING btree ("school_id","session_id","kind",coalesce("subject_member_id", '00000000-0000-0000-0000-000000000000'::uuid)) WHERE kind not in ('plan_printed', 'case_printed', 'approvals_printed');--> statement-breakpoint
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_kind_valid" CHECK (kind in ('school_opened', 'audit_log_viewed', 'teacher_card_viewed', 'plan_printed', 'case_printed', 'approvals_printed'));--> statement-breakpoint
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_subject_by_kind" CHECK ((subject_member_id is not null) = (kind = 'teacher_card_viewed')
          and (subject_plan_id is not null) = (kind = 'plan_printed')
          and (subject_case_id is not null) = (kind = 'case_printed')
          and (with_notes is not null) = (kind = 'case_printed'));--> statement-breakpoint
-- Spec 0036, AC-16: a printout is a disclosure, kept five years like a change; the other reads
-- stay at one year (issue 194). The cutoffs stay the database clock.
CREATE OR REPLACE FUNCTION audit_event_append_only() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND current_user = (select pg_get_userbyid(c.relowner) from pg_class c where c.oid = TG_RELID)
    AND (current_setting('app.purge', true) = 'on'
      OR (current_setting('app.purge', true) = 'retention' AND OLD.created_at < now() - CASE
        WHEN OLD.kind IN ('plan_printed', 'case_printed', 'approvals_printed') THEN interval '5 years'
        ELSE interval '1 year' END)) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'audit_event_append_only: audit events are never changed or deleted'
    USING ERRCODE = 'check_violation', CONSTRAINT = 'audit_event_append_only', TABLE = 'audit_event';
END
$$;
--> statement-breakpoint
-- Replacing the body keeps the owner, the revoke from PUBLIC and the platform role's grant.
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
      WHEN kind IN ('plan_printed', 'case_printed', 'approvals_printed') THEN changes
      ELSE reads END;
  GET DIAGNOSTICS n = ROW_COUNT;
  table_name := 'audit_event'; deleted := n; RETURN NEXT;
  DELETE FROM platform_event WHERE created_at < changes;
  GET DIAGNOSTICS n = ROW_COUNT;
  table_name := 'platform_event'; deleted := n; RETURN NEXT;
  PERFORM set_config('app.purge', '', true);
END
$$;
