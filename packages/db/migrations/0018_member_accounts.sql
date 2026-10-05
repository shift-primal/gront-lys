-- Hand written first (spec 0010): the policies below call it. Whether the transaction's user is
-- the active faglig leder of the school in context. A function, like app_school_is_closed: a
-- policy on member, or on a table whose policy reads member, cannot read member without recursing.
CREATE OR REPLACE FUNCTION app_actor_is_faglig_leder() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    select exists (
      select 1 from public.member
      where school_id = public.app_school_id() and user_id = public.app_user_id()
        and role = 'faglig_leder' and status = 'active'
    )
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_actor_is_faglig_leder() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_actor_is_faglig_leder() TO gront_lys_app;
--> statement-breakpoint
CREATE TABLE "member_event" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"school_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"actor_member_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"from_role" text,
	"to_role" text,
	CONSTRAINT "member_event_school_scope_key" UNIQUE("school_id","id"),
	CONSTRAINT "member_event_kind_valid" CHECK (kind in ('member_invited', 'invite_resent', 'invite_withdrawn', 'invite_accepted', 'member_deactivated', 'member_reactivated', 'role_changed', 'password_reset_sent')),
	CONSTRAINT "member_event_from_role_valid" CHECK (from_role is null or from_role in ('faglig_leder', 'deputy_lead', 'teacher', 'office')),
	CONSTRAINT "member_event_to_role_valid" CHECK (to_role is null or to_role in ('faglig_leder', 'deputy_lead', 'teacher', 'office')),
	CONSTRAINT "member_event_roles_by_kind" CHECK ((from_role is not null) = (kind = 'role_changed') and (to_role is not null) = (kind in ('role_changed', 'member_invited')))
);
--> statement-breakpoint
ALTER TABLE "member_event" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "member_event" ADD CONSTRAINT "member_event_school_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_event" ADD CONSTRAINT "member_event_actor_fk" FOREIGN KEY ("school_id","actor_member_id") REFERENCES "public"."member"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_event" ADD CONSTRAINT "member_event_member_fk" FOREIGN KEY ("school_id","member_id") REFERENCES "public"."member"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "member_event_member_idx" ON "member_event" USING btree ("school_id","member_id","created_at");--> statement-breakpoint
DROP POLICY "member_invite_app_all" ON "member_invite" CASCADE;--> statement-breakpoint
CREATE POLICY "email_delivery_app_select" ON "email_delivery" AS PERMISSIVE FOR SELECT TO "gront_lys_app" USING (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "member_invite_app_select" ON "member_invite" AS PERMISSIVE FOR SELECT TO "gront_lys_app" USING (school_id = app_school_id() and (app_actor_is_faglig_leder() or exists (select 1 from member m where m.school_id = member_invite.school_id and m.id = member_invite.member_id and m.user_id = app_user_id())));--> statement-breakpoint
CREATE POLICY "member_invite_app_delete" ON "member_invite" AS PERMISSIVE FOR DELETE TO "gront_lys_app" USING (school_id = app_school_id() and (app_actor_is_faglig_leder() or exists (select 1 from member m where m.school_id = member_invite.school_id and m.id = member_invite.member_id and m.user_id = app_user_id())));--> statement-breakpoint
CREATE POLICY "member_invite_app_insert" ON "member_invite" AS PERMISSIVE FOR INSERT TO "gront_lys_app" WITH CHECK (school_id = app_school_id() and app_actor_is_faglig_leder() and exists (select 1 from member m where m.school_id = member_invite.school_id and m.id = member_invite.member_id and m.role <> 'faglig_leder' and m.status in ('invited', 'no_login')));--> statement-breakpoint
CREATE POLICY "member_invite_app_update" ON "member_invite" AS PERMISSIVE FOR UPDATE TO "gront_lys_app" USING (school_id = app_school_id() and app_actor_is_faglig_leder() and exists (select 1 from member m where m.school_id = member_invite.school_id and m.id = member_invite.member_id and m.role <> 'faglig_leder' and m.status in ('invited', 'no_login'))) WITH CHECK (school_id = app_school_id() and app_actor_is_faglig_leder() and exists (select 1 from member m where m.school_id = member_invite.school_id and m.id = member_invite.member_id and m.role <> 'faglig_leder' and m.status in ('invited', 'no_login')));--> statement-breakpoint
CREATE POLICY "member_event_app_all" ON "member_event" AS PERMISSIVE FOR ALL TO "gront_lys_app" USING (school_id = app_school_id()) WITH CHECK (school_id = app_school_id());--> statement-breakpoint
CREATE POLICY "member_event_app_open_insert" ON "member_event" AS RESTRICTIVE FOR INSERT TO "gront_lys_app" WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "member_event_app_open_update" ON "member_event" AS RESTRICTIVE FOR UPDATE TO "gront_lys_app" USING (not app_school_is_closed()) WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "member_event_app_open_delete" ON "member_event" AS RESTRICTIVE FOR DELETE TO "gront_lys_app" USING (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "member_event_app_leader_select" ON "member_event" AS RESTRICTIVE FOR SELECT TO "gront_lys_app" USING (app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "member_event_app_leader_insert" ON "member_event" AS RESTRICTIVE FOR INSERT TO "gront_lys_app" WITH CHECK (app_actor_is_faglig_leder() or (kind = 'invite_accepted' and actor_member_id = member_id and exists (select 1 from member m where m.school_id = member_event.school_id and m.id = member_event.member_id and m.user_id = app_user_id())));
--> statement-breakpoint
-- Hand written below (spec 0010). FORCE is defence in depth, as on every RLS table.
ALTER TABLE "member_event" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER member_event_touch BEFORE UPDATE ON "member_event"
  FOR EACH ROW EXECUTE FUNCTION app_touch_row();
--> statement-breakpoint
-- Append only: the app role reads and inserts, through the leader policies above.
GRANT SELECT, INSERT ON "member_event" TO gront_lys_app;
--> statement-breakpoint
-- No role changes a row. Only the table's owner deletes, and only in a transaction that set
-- app.purge to on: the purge of a closed school, which deletes member_event before member.
CREATE OR REPLACE FUNCTION member_event_append_only() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND current_user = (select pg_get_userbyid(c.relowner) from pg_class c where c.oid = TG_RELID)
    AND current_setting('app.purge', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'member_event_append_only: member events are never changed or deleted'
    USING ERRCODE = 'check_violation', CONSTRAINT = 'member_event_append_only', TABLE = 'member_event';
END
$$;
--> statement-breakpoint
CREATE TRIGGER member_event_append_only BEFORE UPDATE OR DELETE ON "member_event"
  FOR EACH ROW EXECUTE FUNCTION member_event_append_only();
--> statement-breakpoint
-- The active faglig leder makes, replaces and withdraws invites for everyone but a faglig leder
-- (the policies above). SELECT and DELETE (the accept) stay from spec 0008.
GRANT INSERT ON "member_invite" TO gront_lys_app;
--> statement-breakpoint
GRANT UPDATE (token_hash, expires_at, email, created_by_user_id, delivery_id) ON "member_invite" TO gront_lys_app;
--> statement-breakpoint
-- The people page reads its school's invite emails (policy email_delivery_app_select).
GRANT SELECT ON "email_delivery" TO gront_lys_app;
--> statement-breakpoint
-- The app role writes member rows only as the school's active faglig leder, or for the invitee's
-- own accept (spec 0010, AC-14). An UPDATE that leaves these columns alone (the touch trigger's
-- version and updated_at) passes. SECURITY INVOKER, so current_user is the caller: the platform
-- and owner roles are unaffected. Closes spec 0002's Follow-up for #5.
CREATE OR REPLACE FUNCTION member_app_guard() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF current_user <> 'gront_lys_app' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE'
    AND (NEW.role, NEW.status, NEW.user_id, NEW.invited_by_member_id, NEW.given_name,
         NEW.family_name, NEW.deactivated_at, NEW.anonymised_at)
      IS NOT DISTINCT FROM
        (OLD.role, OLD.status, OLD.user_id, OLD.invited_by_member_id, OLD.given_name,
         OLD.family_name, OLD.deactivated_at, OLD.anonymised_at) THEN
    RETURN NEW;
  END IF;
  IF app_actor_is_faglig_leder() THEN
    RETURN NEW;
  END IF;
  -- The invitee's own accept, any role (the first leader's included).
  IF TG_OP = 'UPDATE'
    AND OLD.status = 'invited' AND NEW.status = 'active'
    AND OLD.user_id = app_user_id() AND NEW.user_id IS NOT DISTINCT FROM OLD.user_id
    AND NEW.invited_by_member_id IS NULL
    AND NEW.role = OLD.role
    AND NEW.given_name IS NOT DISTINCT FROM OLD.given_name
    AND NEW.family_name IS NOT DISTINCT FROM OLD.family_name
    AND NEW.deactivated_at IS NULL AND NEW.anonymised_at IS NULL THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'member_app_guard: only the faglig leder changes a member'
    USING ERRCODE = 'insufficient_privilege', TABLE = 'member';
END
$$;
--> statement-breakpoint
CREATE TRIGGER member_app_guard BEFORE INSERT OR UPDATE ON "member"
  FOR EACH ROW EXECUTE FUNCTION member_app_guard();
