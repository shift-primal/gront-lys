-- One yes or no across RLS (it runs as the owner), so the platform policies below never read
-- other members' rows themselves.
CREATE OR REPLACE FUNCTION school_has_active_faglig_leder(p_school_id uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    select exists (
      select 1 from public.member
      where school_id = p_school_id and role = 'faglig_leder' and status = 'active'
    )
  $$;
--> statement-breakpoint
-- Postgres grants EXECUTE to PUBLIC by default, which would let the app role probe any school id.
REVOKE ALL ON FUNCTION school_has_active_faglig_leder(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION school_has_active_faglig_leder(uuid) TO gront_lys_platform;
--> statement-breakpoint
-- A closed school stays closed for every role, the owner included; the purge deletes instead.
CREATE OR REPLACE FUNCTION school_closed_is_final() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF old.status = 'closed' AND (
    new.status IS DISTINCT FROM old.status OR new.closed_at IS DISTINCT FROM old.closed_at
  ) THEN
    RAISE EXCEPTION 'school_closed_is_final: a closed school keeps its status'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'school_closed_is_final', TABLE = 'school';
  END IF;
  RETURN new;
END
$$;
--> statement-breakpoint
CREATE TRIGGER school_closed_is_final BEFORE UPDATE ON "school"
  FOR EACH ROW EXECUTE FUNCTION school_closed_is_final();
--> statement-breakpoint
ALTER TABLE "member" DROP CONSTRAINT "member_login_matches_status";--> statement-breakpoint
DROP INDEX "member_one_faglig_leder";--> statement-breakpoint
ALTER TABLE "member" ADD COLUMN "invited_by_member_id" uuid;--> statement-breakpoint
ALTER TABLE "member" ADD COLUMN "deactivated_at" timestamp with time zone;--> statement-breakpoint
-- Rows already deactivated get the best date they hold. member_touch is off for this one
-- statement, so updated_at and version stay as they were.
ALTER TABLE "member" DISABLE TRIGGER member_touch;
--> statement-breakpoint
UPDATE "member" SET deactivated_at = updated_at WHERE status = 'deactivated';
--> statement-breakpoint
ALTER TABLE "member" ENABLE TRIGGER member_touch;
--> statement-breakpoint
ALTER TABLE "member" ADD CONSTRAINT "member_invited_by_fk" FOREIGN KEY ("school_id","invited_by_member_id") REFERENCES "public"."member"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "member_one_faglig_leder_invite" ON "member" USING btree ("school_id") WHERE role = 'faglig_leder' and status = 'invited';--> statement-breakpoint
CREATE UNIQUE INDEX "member_one_faglig_leder" ON "member" USING btree ("school_id") WHERE role = 'faglig_leder' and status = 'active';--> statement-breakpoint
ALTER TABLE "member" ADD CONSTRAINT "member_deactivated_at_matches_status" CHECK ((status = 'deactivated') = (deactivated_at is not null));--> statement-breakpoint
ALTER TABLE "member" ADD CONSTRAINT "member_login_matches_status" CHECK ((status in ('invited', 'active') and user_id is not null) or (status = 'no_login' and user_id is null) or (status = 'deactivated' and (anonymised_at is null or user_id is null)));--> statement-breakpoint
DROP POLICY "member_platform_all" ON "member" CASCADE;--> statement-breakpoint
CREATE POLICY "member_platform_select" ON "member" AS PERMISSIVE FOR SELECT TO "gront_lys_platform" USING (true);--> statement-breakpoint
CREATE POLICY "member_platform_insert" ON "member" AS PERMISSIVE FOR INSERT TO "gront_lys_platform" WITH CHECK (role = 'faglig_leder' and status in ('no_login', 'invited') and invited_by_member_id is null and not school_has_active_faglig_leder(school_id));--> statement-breakpoint
CREATE POLICY "member_platform_update" ON "member" AS PERMISSIVE FOR UPDATE TO "gront_lys_platform" USING (role = 'faglig_leder' and status in ('no_login', 'invited') and invited_by_member_id is null and not school_has_active_faglig_leder(school_id)) WITH CHECK (role = 'faglig_leder' and status in ('no_login', 'invited') and invited_by_member_id is null and not school_has_active_faglig_leder(school_id));