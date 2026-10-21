-- Spec 0026, AC-5: whether a hospitering is counted on a plan line (a `plan_execution` naming it
-- that is not withdrawn), for whoever may move its date. `plan_execution`'s RLS shows executions
-- only to the faglig leder and the line's people, so a deputy lead owning a hospitering could not
-- see that it is counted. This answers a boolean only, and only for a case the caller may see
-- (`app_case_visible`, the same rule as `case_file`'s RLS), so a hidden case's id answers false.
CREATE FUNCTION app_hospitering_counted(p_case_id uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
  AS $$
    select exists (
      select 1
      from public.plan_execution e
      join public.case_file c on c.school_id = e.school_id and c.id = e.hospitering_case_id
      where e.school_id = public.app_school_id()
        and e.hospitering_case_id = p_case_id
        and e.withdrawn_at is null
        and public.app_case_visible(c.id, c.owner_member_id, c.audience, c.class_code)
    )
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_hospitering_counted(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_hospitering_counted(uuid) TO gront_lys_app;
