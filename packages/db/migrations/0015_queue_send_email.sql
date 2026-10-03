-- The app role queues reset emails through this one function (spec 0006, AC-7, AC-15). It
-- holds no rights on Graphile Worker's tables, whose rows carry other jobs' payloads.
-- plpgsql, so it can be created before `pnpm db:migrate` installs the graphile_worker schema.
CREATE FUNCTION app_queue_send_email(payload json) RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = pg_catalog, pg_temp
  AS $$
BEGIN
  PERFORM graphile_worker.add_job('send_email', payload, max_attempts => 3);
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_queue_send_email(json) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_queue_send_email(json) TO gront_lys_app;
