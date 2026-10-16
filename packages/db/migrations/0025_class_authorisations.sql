CREATE TABLE "class_authorisation" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"school_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"member_id" uuid NOT NULL,
	"class_code" text NOT NULL,
	"ended_on" date,
	CONSTRAINT "class_authorisation_school_scope_key" UNIQUE("school_id","id"),
	CONSTRAINT "class_authorisation_not_b78" CHECK (class_code <> 'B78')
);
--> statement-breakpoint
ALTER TABLE "class_authorisation" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "class_authorisation_check" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"school_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"authorisation_id" uuid NOT NULL,
	"shown" text NOT NULL,
	"shown_note" text,
	"checked_on" date NOT NULL,
	"valid_until" date NOT NULL,
	"confirmed_by_member_id" uuid NOT NULL,
	"confirmed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "class_authorisation_check_school_scope_key" UNIQUE("school_id","id"),
	CONSTRAINT "class_authorisation_check_shown_valid" CHECK (shown in ('svv', 'teacher_document', 'other')),
	CONSTRAINT "class_authorisation_check_shown_note_length" CHECK (length(shown_note) between 1 and 200),
	CONSTRAINT "class_authorisation_check_shown_note_other" CHECK (shown_note is null or shown = 'other'),
	CONSTRAINT "class_authorisation_check_valid_until_after_checked" CHECK (valid_until >= checked_on)
);
--> statement-breakpoint
ALTER TABLE "class_authorisation_check" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "member_event" DROP CONSTRAINT "member_event_kind_valid";--> statement-breakpoint
ALTER TABLE "deputy_area_assignment" ADD COLUMN "practice_confirmed_by_member_id" uuid;--> statement-breakpoint
ALTER TABLE "class_authorisation" ADD CONSTRAINT "class_authorisation_school_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_authorisation" ADD CONSTRAINT "class_authorisation_member_fk" FOREIGN KEY ("school_id","member_id") REFERENCES "public"."member"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_authorisation" ADD CONSTRAINT "class_authorisation_class_fk" FOREIGN KEY ("class_code") REFERENCES "public"."licence_class"("code") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_authorisation_check" ADD CONSTRAINT "class_authorisation_check_school_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_authorisation_check" ADD CONSTRAINT "class_authorisation_check_authorisation_fk" FOREIGN KEY ("school_id","authorisation_id") REFERENCES "public"."class_authorisation"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_authorisation_check" ADD CONSTRAINT "class_authorisation_check_confirmed_by_fk" FOREIGN KEY ("school_id","confirmed_by_member_id") REFERENCES "public"."member"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "class_authorisation_one_current" ON "class_authorisation" USING btree ("school_id","member_id","class_code") WHERE ended_on is null;--> statement-breakpoint
CREATE INDEX "class_authorisation_member_idx" ON "class_authorisation" USING btree ("school_id","member_id");--> statement-breakpoint
CREATE INDEX "class_authorisation_current_class_idx" ON "class_authorisation" USING btree ("school_id","class_code") WHERE ended_on is null;--> statement-breakpoint
CREATE INDEX "class_authorisation_check_latest_idx" ON "class_authorisation_check" USING btree ("school_id","authorisation_id","confirmed_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "deputy_area_assignment" ADD CONSTRAINT "deputy_area_practice_confirmed_by_fk" FOREIGN KEY ("school_id","practice_confirmed_by_member_id") REFERENCES "public"."member"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_event" ADD CONSTRAINT "member_event_kind_valid" CHECK (kind in ('member_invited', 'invite_resent', 'invite_withdrawn', 'invite_accepted', 'member_deactivated', 'member_reactivated', 'role_changed', 'password_reset_sent', 'contact_changed', 'contact_permission_changed', 'health_changed', 'health_removed', 'employment_changed', 'teaching_changed', 'competence_added', 'competence_changed', 'competence_removed', 'two_factor_reset', 'authorisation_added', 'authorisation_confirmed', 'authorisation_ended', 'authorisation_removed', 'deputy_area_assigned', 'deputy_area_ended'));--> statement-breakpoint
DROP POLICY "deputy_area_assignment_app_all" ON "deputy_area_assignment" CASCADE;--> statement-breakpoint
CREATE POLICY "deputy_area_assignment_app_select" ON "deputy_area_assignment" AS PERMISSIVE FOR SELECT TO "gront_lys_app" USING (school_id = app_school_id());--> statement-breakpoint
CREATE POLICY "deputy_area_assignment_app_insert" ON "deputy_area_assignment" AS PERMISSIVE FOR INSERT TO "gront_lys_app" WITH CHECK (school_id = app_school_id() and app_actor_is_faglig_leder() and practice_confirmed_by_member_id is not null);--> statement-breakpoint
CREATE POLICY "deputy_area_assignment_app_update" ON "deputy_area_assignment" AS PERMISSIVE FOR UPDATE TO "gront_lys_app" USING (school_id = app_school_id() and app_actor_is_faglig_leder()) WITH CHECK (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "class_authorisation_app_select" ON "class_authorisation" AS PERMISSIVE FOR SELECT TO "gront_lys_app" USING (school_id = app_school_id() and (app_actor_is_faglig_leder() or exists (select 1 from member m where m.school_id = class_authorisation.school_id and m.id = class_authorisation.member_id and m.user_id = app_user_id())));--> statement-breakpoint
CREATE POLICY "class_authorisation_app_insert" ON "class_authorisation" AS PERMISSIVE FOR INSERT TO "gront_lys_app" WITH CHECK (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "class_authorisation_app_update" ON "class_authorisation" AS PERMISSIVE FOR UPDATE TO "gront_lys_app" USING (school_id = app_school_id() and app_actor_is_faglig_leder()) WITH CHECK (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "class_authorisation_app_delete" ON "class_authorisation" AS PERMISSIVE FOR DELETE TO "gront_lys_app" USING (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "class_authorisation_app_open_insert" ON "class_authorisation" AS RESTRICTIVE FOR INSERT TO "gront_lys_app" WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "class_authorisation_app_open_update" ON "class_authorisation" AS RESTRICTIVE FOR UPDATE TO "gront_lys_app" USING (not app_school_is_closed()) WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "class_authorisation_app_open_delete" ON "class_authorisation" AS RESTRICTIVE FOR DELETE TO "gront_lys_app" USING (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "class_authorisation_check_app_select" ON "class_authorisation_check" AS PERMISSIVE FOR SELECT TO "gront_lys_app" USING (school_id = app_school_id() and (app_actor_is_faglig_leder() or exists (select 1 from class_authorisation a join member m on m.school_id = a.school_id and m.id = a.member_id where a.school_id = class_authorisation_check.school_id and a.id = class_authorisation_check.authorisation_id and m.user_id = app_user_id())));--> statement-breakpoint
CREATE POLICY "class_authorisation_check_app_insert" ON "class_authorisation_check" AS PERMISSIVE FOR INSERT TO "gront_lys_app" WITH CHECK (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "class_authorisation_check_app_open_insert" ON "class_authorisation_check" AS RESTRICTIVE FOR INSERT TO "gront_lys_app" WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "class_authorisation_check_app_open_update" ON "class_authorisation_check" AS RESTRICTIVE FOR UPDATE TO "gront_lys_app" USING (not app_school_is_closed()) WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "class_authorisation_check_app_open_delete" ON "class_authorisation_check" AS RESTRICTIVE FOR DELETE TO "gront_lys_app" USING (not app_school_is_closed());--> statement-breakpoint
-- Hand written below (spec 0015). FORCE is defence in depth, as on every RLS table.
ALTER TABLE "class_authorisation" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "class_authorisation_check" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER class_authorisation_touch BEFORE UPDATE ON "class_authorisation"
  FOR EACH ROW EXECUTE FUNCTION app_touch_row();
--> statement-breakpoint
CREATE TRIGGER class_authorisation_check_touch BEFORE UPDATE ON "class_authorisation_check"
  FOR EACH ROW EXECUTE FUNCTION app_touch_row();
--> statement-breakpoint
-- The policies above decide who: only the active faglig leder writes, the leader and the person
-- read. An authorisation changes only by its end date (a confirm touches `updated_at` to bump
-- `version` and lock the row, AC-14), and is deleted only while it has no check (the check's
-- foreign key restricts). A check is only ever inserted. Nothing for the platform role.
GRANT SELECT, INSERT, DELETE ON "class_authorisation" TO gront_lys_app;
--> statement-breakpoint
GRANT UPDATE (ended_on, version, updated_at) ON "class_authorisation" TO gront_lys_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON "class_authorisation_check" TO gront_lys_app;
--> statement-breakpoint
-- No role changes or deletes a check. Only the table's owner deletes, and only in a transaction
-- that set app.purge to on: the purge of a closed school, which deletes the checks before their
-- authorisations, and anonymising a member, which clears `shown_note` (a later follow up).
CREATE OR REPLACE FUNCTION class_authorisation_check_append_only() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF current_user = (select pg_get_userbyid(c.relowner) from pg_class c where c.oid = TG_RELID)
    AND current_setting('app.purge', true) = 'on' THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'class_authorisation_check_append_only: checks are never changed or deleted'
    USING ERRCODE = 'check_violation', CONSTRAINT = 'class_authorisation_check_append_only',
      TABLE = 'class_authorisation_check';
END
$$;
--> statement-breakpoint
CREATE TRIGGER class_authorisation_check_append_only BEFORE UPDATE OR DELETE ON "class_authorisation_check"
  FOR EACH ROW EXECUTE FUNCTION class_authorisation_check_append_only();
--> statement-breakpoint
-- An office member never holds a class authorisation (spec 0002, AC-14), on every role.
CREATE TRIGGER teacher_record_role_check BEFORE INSERT OR UPDATE ON "class_authorisation"
  FOR EACH ROW EXECUTE FUNCTION teacher_record_role_check();
--> statement-breakpoint
-- Ended is final (AC-5): an end date, once set, never changes, on every role.
CREATE OR REPLACE FUNCTION class_authorisation_ended_final() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF OLD.ended_on IS NOT NULL AND NEW.ended_on IS DISTINCT FROM OLD.ended_on THEN
    RAISE EXCEPTION 'class_authorisation_ended_final: an ended authorisation stays ended'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'class_authorisation_ended_final',
        TABLE = 'class_authorisation';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER class_authorisation_ended_final BEFORE UPDATE ON "class_authorisation"
  FOR EACH ROW EXECUTE FUNCTION class_authorisation_ended_final();
--> statement-breakpoint
-- On the app role, the member named as having confirmed a check (AC-4) or the deputy practice
-- (AC-10) is the acting member, never someone else. SECURITY INVOKER, so current_user is the
-- caller; the owner (seed, tests) is not checked.
CREATE OR REPLACE FUNCTION app_confirmer_is_actor() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
DECLARE
  confirmer uuid := to_jsonb(NEW) ->> TG_ARGV[0];
BEGIN
  IF current_user = 'gront_lys_app' AND confirmer IS NOT NULL AND NOT EXISTS (
    select 1 from member m
    where m.school_id = NEW.school_id and m.id = confirmer and m.user_id = app_user_id()
  ) THEN
    RAISE EXCEPTION 'app_confirmer_is_actor: the confirmer must be the acting member'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'app_confirmer_is_actor',
        TABLE = TG_TABLE_NAME;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER class_authorisation_check_confirmer BEFORE INSERT ON "class_authorisation_check"
  FOR EACH ROW EXECUTE FUNCTION app_confirmer_is_actor('confirmed_by_member_id');
--> statement-breakpoint
CREATE TRIGGER deputy_area_practice_confirmer BEFORE INSERT ON "deputy_area_assignment"
  FOR EACH ROW EXECUTE FUNCTION app_confirmer_is_actor('practice_confirmed_by_member_id');
