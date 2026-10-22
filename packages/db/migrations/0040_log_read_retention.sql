-- Spec 0016, amended by issue 194: reads in the school log (opening the school, the log or a
-- teacher card) are kept one year; changes keep five. The cutoffs stay the database clock.
CREATE OR REPLACE FUNCTION audit_event_append_only() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND current_user = (select pg_get_userbyid(c.relowner) from pg_class c where c.oid = TG_RELID)
    AND (current_setting('app.purge', true) = 'on'
      OR (current_setting('app.purge', true) = 'retention' AND OLD.created_at < now() - interval '1 year')) THEN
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
  DELETE FROM audit_event WHERE created_at < reads;
  GET DIAGNOSTICS n = ROW_COUNT;
  table_name := 'audit_event'; deleted := n; RETURN NEXT;
  DELETE FROM platform_event WHERE created_at < changes;
  GET DIAGNOSTICS n = ROW_COUNT;
  table_name := 'platform_event'; deleted := n; RETURN NEXT;
  PERFORM set_config('app.purge', '', true);
END
$$;
