CREATE TABLE "teacher_competence" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"school_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"member_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"description" text,
	"issuer" text,
	"valid_from" date NOT NULL,
	"valid_to" date,
	"note" text,
	CONSTRAINT "teacher_competence_school_scope_key" UNIQUE("school_id","id"),
	CONSTRAINT "teacher_competence_kind_valid" CHECK (kind in ('teacher_training', 'class_extension', 'continuing_education', 'faglig_leder_training', 'safety_course_instructor', 'first_aid_instructor', 'be_b96', 'load_securing', 'other')),
	CONSTRAINT "teacher_competence_description_length" CHECK (length(description) between 1 and 200),
	CONSTRAINT "teacher_competence_issuer_length" CHECK (length(issuer) between 1 and 120),
	CONSTRAINT "teacher_competence_note_length" CHECK (length(note) between 1 and 500),
	CONSTRAINT "teacher_competence_valid_to_after_from" CHECK (valid_to is null or valid_to >= valid_from)
);
--> statement-breakpoint
ALTER TABLE "teacher_competence" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "teacher_health" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"school_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"member_id" uuid NOT NULL,
	"certificate_valid_until" date NOT NULL,
	CONSTRAINT "teacher_health_school_scope_key" UNIQUE("school_id","id")
);
--> statement-breakpoint
ALTER TABLE "teacher_health" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "teacher_profile" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"school_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"member_id" uuid NOT NULL,
	"mobile" text,
	"employment_status" text DEFAULT 'active' NOT NULL,
	"employed_from" date,
	"employed_to" date,
	"teacher_can_edit_contact" boolean DEFAULT false NOT NULL,
	"teaches_tgk" boolean DEFAULT false NOT NULL,
	"teaches_tim" boolean DEFAULT false NOT NULL,
	"teaches_first_aid" boolean DEFAULT false NOT NULL,
	CONSTRAINT "teacher_profile_school_scope_key" UNIQUE("school_id","id"),
	CONSTRAINT "teacher_profile_mobile_format" CHECK (mobile ~ '^\+?[0-9]{8,15}$'),
	CONSTRAINT "teacher_profile_employment_status_valid" CHECK (employment_status in ('active', 'substitute', 'left')),
	CONSTRAINT "teacher_profile_employed_to_after_from" CHECK (employed_to is null or employed_from is null or employed_to >= employed_from),
	CONSTRAINT "teacher_profile_left_has_end" CHECK (employment_status <> 'left' or employed_to is not null)
);
--> statement-breakpoint
ALTER TABLE "teacher_profile" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "member_event" DROP CONSTRAINT "member_event_kind_valid";--> statement-breakpoint
ALTER TABLE "teacher_competence" ADD CONSTRAINT "teacher_competence_school_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teacher_competence" ADD CONSTRAINT "teacher_competence_member_fk" FOREIGN KEY ("school_id","member_id") REFERENCES "public"."member"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teacher_health" ADD CONSTRAINT "teacher_health_school_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teacher_health" ADD CONSTRAINT "teacher_health_member_fk" FOREIGN KEY ("school_id","member_id") REFERENCES "public"."member"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teacher_profile" ADD CONSTRAINT "teacher_profile_school_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teacher_profile" ADD CONSTRAINT "teacher_profile_member_fk" FOREIGN KEY ("school_id","member_id") REFERENCES "public"."member"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "teacher_competence_member_idx" ON "teacher_competence" USING btree ("school_id","member_id");--> statement-breakpoint
CREATE UNIQUE INDEX "teacher_health_school_id_member_id_unique" ON "teacher_health" USING btree ("school_id","member_id");--> statement-breakpoint
CREATE UNIQUE INDEX "teacher_profile_school_id_member_id_unique" ON "teacher_profile" USING btree ("school_id","member_id");--> statement-breakpoint
ALTER TABLE "member_event" ADD CONSTRAINT "member_event_kind_valid" CHECK (kind in ('member_invited', 'invite_resent', 'invite_withdrawn', 'invite_accepted', 'member_deactivated', 'member_reactivated', 'role_changed', 'password_reset_sent', 'contact_changed', 'contact_permission_changed', 'health_changed', 'health_removed', 'employment_changed', 'teaching_changed', 'competence_added', 'competence_changed', 'competence_removed'));--> statement-breakpoint
CREATE POLICY "teacher_competence_app_select" ON "teacher_competence" AS PERMISSIVE FOR SELECT TO "gront_lys_app" USING (school_id = app_school_id() and (app_actor_is_faglig_leder() or exists (select 1 from member m where m.school_id = teacher_competence.school_id and m.id = teacher_competence.member_id and m.user_id = app_user_id())));--> statement-breakpoint
CREATE POLICY "teacher_competence_app_insert" ON "teacher_competence" AS PERMISSIVE FOR INSERT TO "gront_lys_app" WITH CHECK (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "teacher_competence_app_delete" ON "teacher_competence" AS PERMISSIVE FOR DELETE TO "gront_lys_app" USING (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "teacher_competence_app_update" ON "teacher_competence" AS PERMISSIVE FOR UPDATE TO "gront_lys_app" USING (school_id = app_school_id() and app_actor_is_faglig_leder()) WITH CHECK (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "teacher_competence_app_open_insert" ON "teacher_competence" AS RESTRICTIVE FOR INSERT TO "gront_lys_app" WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "teacher_competence_app_open_update" ON "teacher_competence" AS RESTRICTIVE FOR UPDATE TO "gront_lys_app" USING (not app_school_is_closed()) WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "teacher_competence_app_open_delete" ON "teacher_competence" AS RESTRICTIVE FOR DELETE TO "gront_lys_app" USING (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "teacher_health_app_select" ON "teacher_health" AS PERMISSIVE FOR SELECT TO "gront_lys_app" USING (school_id = app_school_id() and (app_actor_is_faglig_leder() or exists (select 1 from member m where m.school_id = teacher_health.school_id and m.id = teacher_health.member_id and m.user_id = app_user_id())));--> statement-breakpoint
CREATE POLICY "teacher_health_app_insert" ON "teacher_health" AS PERMISSIVE FOR INSERT TO "gront_lys_app" WITH CHECK (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "teacher_health_app_delete" ON "teacher_health" AS PERMISSIVE FOR DELETE TO "gront_lys_app" USING (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "teacher_health_app_update" ON "teacher_health" AS PERMISSIVE FOR UPDATE TO "gront_lys_app" USING (school_id = app_school_id() and app_actor_is_faglig_leder()) WITH CHECK (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "teacher_health_app_open_insert" ON "teacher_health" AS RESTRICTIVE FOR INSERT TO "gront_lys_app" WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "teacher_health_app_open_update" ON "teacher_health" AS RESTRICTIVE FOR UPDATE TO "gront_lys_app" USING (not app_school_is_closed()) WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "teacher_health_app_open_delete" ON "teacher_health" AS RESTRICTIVE FOR DELETE TO "gront_lys_app" USING (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "teacher_profile_app_select" ON "teacher_profile" AS PERMISSIVE FOR SELECT TO "gront_lys_app" USING (school_id = app_school_id() and (app_actor_is_faglig_leder() or exists (select 1 from member m where m.school_id = teacher_profile.school_id and m.id = teacher_profile.member_id and m.user_id = app_user_id())));--> statement-breakpoint
CREATE POLICY "teacher_profile_app_insert" ON "teacher_profile" AS PERMISSIVE FOR INSERT TO "gront_lys_app" WITH CHECK (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "teacher_profile_app_delete" ON "teacher_profile" AS PERMISSIVE FOR DELETE TO "gront_lys_app" USING (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "teacher_profile_app_update" ON "teacher_profile" AS PERMISSIVE FOR UPDATE TO "gront_lys_app" USING (school_id = app_school_id() and (app_actor_is_faglig_leder() or exists (select 1 from member m where m.school_id = teacher_profile.school_id and m.id = teacher_profile.member_id and m.user_id = app_user_id()))) WITH CHECK (school_id = app_school_id() and (app_actor_is_faglig_leder() or exists (select 1 from member m where m.school_id = teacher_profile.school_id and m.id = teacher_profile.member_id and m.user_id = app_user_id())));--> statement-breakpoint
CREATE POLICY "teacher_profile_app_open_insert" ON "teacher_profile" AS RESTRICTIVE FOR INSERT TO "gront_lys_app" WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "teacher_profile_app_open_update" ON "teacher_profile" AS RESTRICTIVE FOR UPDATE TO "gront_lys_app" USING (not app_school_is_closed()) WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "teacher_profile_app_open_delete" ON "teacher_profile" AS RESTRICTIVE FOR DELETE TO "gront_lys_app" USING (not app_school_is_closed());--> statement-breakpoint
ALTER POLICY "member_event_app_leader_insert" ON "member_event" TO gront_lys_app WITH CHECK (app_actor_is_faglig_leder() or (kind in ('invite_accepted', 'contact_changed') and actor_member_id = member_id and exists (select 1 from member m where m.school_id = member_event.school_id and m.id = member_event.member_id and m.user_id = app_user_id())));--> statement-breakpoint
-- Hand written below (spec 0013). FORCE is defence in depth, as on every RLS table.
ALTER TABLE "teacher_profile" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "teacher_health" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "teacher_competence" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER teacher_profile_touch BEFORE UPDATE ON "teacher_profile"
  FOR EACH ROW EXECUTE FUNCTION app_touch_row();
--> statement-breakpoint
CREATE TRIGGER teacher_health_touch BEFORE UPDATE ON "teacher_health"
  FOR EACH ROW EXECUTE FUNCTION app_touch_row();
--> statement-breakpoint
CREATE TRIGGER teacher_competence_touch BEFORE UPDATE ON "teacher_competence"
  FOR EACH ROW EXECUTE FUNCTION app_touch_row();
--> statement-breakpoint
-- The policies above decide who: the leader writes, the card's own person reads and updates
-- their profile row (narrowed by teacher_profile_app_guard). DELETE is the leader's only, on the
-- health date and on a competence typed by mistake; a profile is never deleted by the app, but
-- the grant is the same on all three. Nothing for the platform role.
GRANT SELECT, INSERT, UPDATE, DELETE ON "teacher_profile" TO gront_lys_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "teacher_health" TO gront_lys_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "teacher_competence" TO gront_lys_app;
--> statement-breakpoint
-- A teacher or deputy changes only their own mobile, and only while the leader allows it
-- (AC-15). Every other column, `school_id` and `member_id` included, must stay as it was; the
-- trigger runs before app_touch_row (names sort), so `version` and `updated_at` are left out of
-- the comparison. SECURITY INVOKER, so the platform and owner roles are unaffected.
CREATE OR REPLACE FUNCTION teacher_profile_app_guard() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF current_user <> 'gront_lys_app' THEN
    RETURN NEW;
  END IF;
  IF app_actor_is_faglig_leder() THEN
    RETURN NEW;
  END IF;
  IF OLD.teacher_can_edit_contact
    AND (NEW.id, NEW.school_id, NEW.member_id, NEW.created_at, NEW.employment_status,
         NEW.employed_from, NEW.employed_to, NEW.teacher_can_edit_contact, NEW.teaches_tgk,
         NEW.teaches_tim, NEW.teaches_first_aid)
      IS NOT DISTINCT FROM
        (OLD.id, OLD.school_id, OLD.member_id, OLD.created_at, OLD.employment_status,
         OLD.employed_from, OLD.employed_to, OLD.teacher_can_edit_contact, OLD.teaches_tgk,
         OLD.teaches_tim, OLD.teaches_first_aid) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'teacher_profile_app_guard: only the faglig leder changes a teacher card'
    USING ERRCODE = 'insufficient_privilege', TABLE = 'teacher_profile';
END
$$;
--> statement-breakpoint
CREATE TRIGGER teacher_profile_app_guard BEFORE UPDATE ON "teacher_profile"
  FOR EACH ROW EXECUTE FUNCTION teacher_profile_app_guard();
--> statement-breakpoint
-- An office member never has a teacher record (spec 0002, AC-14), on every role. A former
-- teacher's rows stay as history once the role changes; they are just never written again.
CREATE OR REPLACE FUNCTION teacher_record_role_check() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM member m
             WHERE m.school_id = NEW.school_id AND m.id = NEW.member_id AND m.role = 'office') THEN
    RAISE EXCEPTION 'teacher_record_role_check: an office member has no teacher card'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'teacher_record_role_check',
        TABLE = TG_TABLE_NAME;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER teacher_record_role_check BEFORE INSERT OR UPDATE ON "teacher_profile"
  FOR EACH ROW EXECUTE FUNCTION teacher_record_role_check();
--> statement-breakpoint
CREATE TRIGGER teacher_record_role_check BEFORE INSERT OR UPDATE ON "teacher_health"
  FOR EACH ROW EXECUTE FUNCTION teacher_record_role_check();
--> statement-breakpoint
CREATE TRIGGER teacher_record_role_check BEFORE INSERT OR UPDATE ON "teacher_competence"
  FOR EACH ROW EXECUTE FUNCTION teacher_record_role_check();
