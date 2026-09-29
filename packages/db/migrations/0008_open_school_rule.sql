-- Answers "is the school in my context closed?" across RLS (it runs as the owner). A function,
-- not a subquery in the member policies: those would expand school's policy, which reads member
-- again, and Postgres stops that as infinite recursion. No argument, so the app role can only
-- ask about the school its own context names.
CREATE OR REPLACE FUNCTION app_school_is_closed() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    select exists (
      select 1 from public.school where id = public.app_school_id() and status = 'closed'
    )
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_school_is_closed() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_school_is_closed() TO gront_lys_app;
--> statement-breakpoint
CREATE POLICY "member_app_open_insert" ON "member" AS RESTRICTIVE FOR INSERT TO "gront_lys_app" WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "member_app_open_update" ON "member" AS RESTRICTIVE FOR UPDATE TO "gront_lys_app" USING (not app_school_is_closed()) WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "member_app_open_delete" ON "member" AS RESTRICTIVE FOR DELETE TO "gront_lys_app" USING (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "school_app_open_update" ON "school" AS RESTRICTIVE FOR UPDATE TO "gront_lys_app" USING (status <> 'closed') WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "school_platform_open_update" ON "school" AS RESTRICTIVE FOR UPDATE TO "gront_lys_platform" USING (status <> 'closed') WITH CHECK (true);--> statement-breakpoint
ALTER POLICY "member_platform_insert" ON "member" TO gront_lys_platform WITH CHECK (role = 'faglig_leder' and status in ('no_login', 'invited') and not school_has_active_faglig_leder(school_id) and not exists (select 1 from school s where s.id = member.school_id and s.status = 'closed') and invited_by_member_id is null);--> statement-breakpoint
ALTER POLICY "member_platform_update" ON "member" TO gront_lys_platform USING (role = 'faglig_leder' and status in ('no_login', 'invited') and not school_has_active_faglig_leder(school_id) and not exists (select 1 from school s where s.id = member.school_id and s.status = 'closed')) WITH CHECK (role = 'faglig_leder' and status in ('no_login', 'invited') and not school_has_active_faglig_leder(school_id) and not exists (select 1 from school s where s.id = member.school_id and s.status = 'closed') and invited_by_member_id is null);