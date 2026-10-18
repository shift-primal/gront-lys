-- Hand written (spec 0023, AC-17): the old "valid until" dates and the etterutdanning
-- competence rows are dropped, as Kasper chose; no real school has any. They go first, so the
-- NOT NULL column and the narrowed kind CHECK below apply to empty sets.
DELETE FROM "teacher_health";
--> statement-breakpoint
DELETE FROM "teacher_competence" WHERE kind = 'continuing_education';
--> statement-breakpoint
CREATE TABLE "teacher_approval_period" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"school_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"member_id" uuid NOT NULL,
	"period_ends_on" date NOT NULL,
	CONSTRAINT "teacher_approval_period_school_scope_key" UNIQUE("school_id","id"),
	CONSTRAINT "teacher_approval_period_ends_on_range" CHECK (period_ends_on between '1950-01-01' and '2100-12-31')
);
--> statement-breakpoint
ALTER TABLE "teacher_approval_period" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "teacher_continuing_education" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"school_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"member_id" uuid NOT NULL,
	"part" text NOT NULL,
	"completed_on" date NOT NULL,
	CONSTRAINT "teacher_continuing_education_school_scope_key" UNIQUE("school_id","id"),
	CONSTRAINT "teacher_continuing_education_part_valid" CHECK (part in ('general', 'mc', 'am146', 'be', 'heavy', 's', 't', 'leader'))
);
--> statement-breakpoint
ALTER TABLE "teacher_continuing_education" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "member_event" DROP CONSTRAINT "member_event_kind_valid";--> statement-breakpoint
ALTER TABLE "teacher_competence" DROP CONSTRAINT "teacher_competence_kind_valid";--> statement-breakpoint
ALTER TABLE "teacher_health" ADD COLUMN "delivered_on" date NOT NULL;--> statement-breakpoint
ALTER TABLE "teacher_approval_period" ADD CONSTRAINT "teacher_approval_period_school_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teacher_approval_period" ADD CONSTRAINT "teacher_approval_period_member_fk" FOREIGN KEY ("school_id","member_id") REFERENCES "public"."member"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teacher_continuing_education" ADD CONSTRAINT "teacher_continuing_education_school_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teacher_continuing_education" ADD CONSTRAINT "teacher_continuing_education_member_fk" FOREIGN KEY ("school_id","member_id") REFERENCES "public"."member"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "teacher_approval_period_school_id_member_id_unique" ON "teacher_approval_period" USING btree ("school_id","member_id");--> statement-breakpoint
CREATE UNIQUE INDEX "teacher_continuing_education_part_day_unique" ON "teacher_continuing_education" USING btree ("school_id","member_id","part","completed_on");--> statement-breakpoint
CREATE INDEX "teacher_continuing_education_member_idx" ON "teacher_continuing_education" USING btree ("school_id","member_id");--> statement-breakpoint
ALTER TABLE "teacher_health" DROP COLUMN "certificate_valid_until";--> statement-breakpoint
ALTER TABLE "member_event" ADD CONSTRAINT "member_event_kind_valid" CHECK (kind in ('member_invited', 'invite_resent', 'invite_withdrawn', 'invite_accepted', 'member_deactivated', 'member_reactivated', 'role_changed', 'password_reset_sent', 'contact_changed', 'contact_permission_changed', 'health_changed', 'health_removed', 'employment_changed', 'teaching_changed', 'competence_added', 'competence_changed', 'competence_removed', 'two_factor_reset', 'authorisation_added', 'authorisation_confirmed', 'authorisation_ended', 'authorisation_removed', 'deputy_area_assigned', 'deputy_area_ended', 'approval_period_changed', 'approval_period_removed', 'continuing_education_added', 'continuing_education_removed'));--> statement-breakpoint
ALTER TABLE "teacher_competence" ADD CONSTRAINT "teacher_competence_kind_valid" CHECK (kind in ('teacher_training', 'class_extension', 'faglig_leder_training', 'safety_course_instructor', 'first_aid_instructor', 'be_b96', 'load_securing', 'other'));--> statement-breakpoint
CREATE POLICY "teacher_approval_period_app_select" ON "teacher_approval_period" AS PERMISSIVE FOR SELECT TO "gront_lys_app" USING (school_id = app_school_id() and (app_actor_is_faglig_leder() or exists (select 1 from member m where m.school_id = teacher_approval_period.school_id and m.id = teacher_approval_period.member_id and m.user_id = app_user_id())));--> statement-breakpoint
CREATE POLICY "teacher_approval_period_app_insert" ON "teacher_approval_period" AS PERMISSIVE FOR INSERT TO "gront_lys_app" WITH CHECK (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "teacher_approval_period_app_delete" ON "teacher_approval_period" AS PERMISSIVE FOR DELETE TO "gront_lys_app" USING (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "teacher_approval_period_app_update" ON "teacher_approval_period" AS PERMISSIVE FOR UPDATE TO "gront_lys_app" USING (school_id = app_school_id() and app_actor_is_faglig_leder()) WITH CHECK (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "teacher_approval_period_app_open_insert" ON "teacher_approval_period" AS RESTRICTIVE FOR INSERT TO "gront_lys_app" WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "teacher_approval_period_app_open_update" ON "teacher_approval_period" AS RESTRICTIVE FOR UPDATE TO "gront_lys_app" USING (not app_school_is_closed()) WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "teacher_approval_period_app_open_delete" ON "teacher_approval_period" AS RESTRICTIVE FOR DELETE TO "gront_lys_app" USING (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "teacher_continuing_education_app_select" ON "teacher_continuing_education" AS PERMISSIVE FOR SELECT TO "gront_lys_app" USING (school_id = app_school_id() and (app_actor_is_faglig_leder() or exists (select 1 from member m where m.school_id = teacher_continuing_education.school_id and m.id = teacher_continuing_education.member_id and m.user_id = app_user_id())));--> statement-breakpoint
CREATE POLICY "teacher_continuing_education_app_insert" ON "teacher_continuing_education" AS PERMISSIVE FOR INSERT TO "gront_lys_app" WITH CHECK (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "teacher_continuing_education_app_delete" ON "teacher_continuing_education" AS PERMISSIVE FOR DELETE TO "gront_lys_app" USING (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "teacher_continuing_education_app_open_insert" ON "teacher_continuing_education" AS RESTRICTIVE FOR INSERT TO "gront_lys_app" WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "teacher_continuing_education_app_open_update" ON "teacher_continuing_education" AS RESTRICTIVE FOR UPDATE TO "gront_lys_app" USING (not app_school_is_closed()) WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "teacher_continuing_education_app_open_delete" ON "teacher_continuing_education" AS RESTRICTIVE FOR DELETE TO "gront_lys_app" USING (not app_school_is_closed());
--> statement-breakpoint
-- Hand written below (spec 0023). FORCE is defence in depth, as on every RLS table.
ALTER TABLE "teacher_approval_period" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "teacher_continuing_education" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER teacher_approval_period_touch BEFORE UPDATE ON "teacher_approval_period"
  FOR EACH ROW EXECUTE FUNCTION app_touch_row();
--> statement-breakpoint
CREATE TRIGGER teacher_continuing_education_touch BEFORE UPDATE ON "teacher_continuing_education"
  FOR EACH ROW EXECUTE FUNCTION app_touch_row();
--> statement-breakpoint
-- The policies above decide who: the leader writes, the leader and the row's own person read.
-- A completed part has no UPDATE policy, so it is only inserted and deleted. Nothing for the
-- platform role.
GRANT SELECT, INSERT, UPDATE, DELETE ON "teacher_approval_period" TO gront_lys_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "teacher_continuing_education" TO gront_lys_app;
--> statement-breakpoint
-- An office member never has a teacher record (spec 0002, AC-14), on every role.
CREATE TRIGGER teacher_record_role_check BEFORE INSERT OR UPDATE ON "teacher_approval_period"
  FOR EACH ROW EXECUTE FUNCTION teacher_record_role_check();
--> statement-breakpoint
CREATE TRIGGER teacher_record_role_check BEFORE INSERT OR UPDATE ON "teacher_continuing_education"
  FOR EACH ROW EXECUTE FUNCTION teacher_record_role_check();
