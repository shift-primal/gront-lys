CREATE TABLE "deputy_area_assignment" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"school_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"area" text NOT NULL,
	"member_id" uuid NOT NULL,
	"assigned_on" date NOT NULL,
	"ended_on" date,
	CONSTRAINT "deputy_area_assignment_school_scope_key" UNIQUE("school_id","id"),
	CONSTRAINT "deputy_area_area_valid" CHECK (area in ('mc', 'am146', 'tractor')),
	CONSTRAINT "deputy_area_dates" CHECK (ended_on is null or ended_on >= assigned_on)
);
--> statement-breakpoint
ALTER TABLE "deputy_area_assignment" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "case_event" DROP CONSTRAINT "case_event_kind_valid";--> statement-breakpoint
-- Existing cases were visible to the whole school, so they start as `standard`; the default
-- goes again, so every create names its audience.
ALTER TABLE "case_file" ADD COLUMN "audience" text DEFAULT 'standard' NOT NULL;--> statement-breakpoint
ALTER TABLE "case_file" ALTER COLUMN "audience" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "deputy_area_assignment" ADD CONSTRAINT "deputy_area_assignment_school_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deputy_area_assignment" ADD CONSTRAINT "deputy_area_member_fk" FOREIGN KEY ("school_id","member_id") REFERENCES "public"."member"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "deputy_area_one_current" ON "deputy_area_assignment" USING btree ("school_id","area") WHERE ended_on is null;--> statement-breakpoint
CREATE INDEX "deputy_area_current_member_idx" ON "deputy_area_assignment" USING btree ("school_id","member_id") WHERE ended_on is null;--> statement-breakpoint
-- Spec 0004: whether the member asking may know this case exists. It reads the tables as the
-- owner, past RLS, so the case policies that call it never recurse. A context with neither an
-- active member nor the system flag sees nothing.
CREATE OR REPLACE FUNCTION app_case_visible(
  p_case_id uuid, p_owner uuid, p_audience text, p_class_code text
) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    select case
      when current_setting('app.actor', true) = 'system' then true
      else coalesce((
        select m.role = 'faglig_leder'
          or m.id = p_owner
          or exists (
            select 1 from public.case_person p
            where p.school_id = m.school_id and p.case_id = p_case_id and p.member_id = m.id
          )
          or (p_audience = 'team' and m.role in ('teacher', 'deputy_lead'))
          or (p_audience in ('standard', 'team') and m.role = 'deputy_lead' and exists (
            select 1 from public.deputy_area_assignment d
              join public.licence_class l on l.deputy_area = d.area
            where d.school_id = m.school_id and d.member_id = m.id
              and d.ended_on is null and l.code = p_class_code
          ))
        from public.member m
        where m.school_id = public.app_school_id()
          and m.user_id = public.app_user_id()
          and m.status = 'active'
      ), false)
    end
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_case_visible(uuid, uuid, text, text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_case_visible(uuid, uuid, text, text) TO gront_lys_app;
--> statement-breakpoint
ALTER TABLE "case_event" ADD CONSTRAINT "case_event_kind_valid" CHECK (kind in ('created', 'step_changed', 'closed', 'cancelled', 'reopened', 'title_changed', 'severity_changed', 'owner_changed', 'class_changed', 'due_set', 'due_changed', 'note_added', 'entry_added', 'section_saved', 'person_added', 'person_removed', 'audience_changed', 'entry_shared', 'entry_unshared'));--> statement-breakpoint
ALTER TABLE "case_file" ADD CONSTRAINT "case_file_audience_valid" CHECK (audience in ('restricted', 'standard', 'team'));--> statement-breakpoint
CREATE POLICY "case_event_app_visible_select" ON "case_event" AS RESTRICTIVE FOR SELECT TO "gront_lys_app" USING (exists (select 1 from case_file c where c.school_id = case_event.school_id and c.id = case_event.case_id));--> statement-breakpoint
CREATE POLICY "case_event_app_visible_insert" ON "case_event" AS RESTRICTIVE FOR INSERT TO "gront_lys_app" WITH CHECK (exists (select 1 from case_file c where c.school_id = case_event.school_id and c.id = case_event.case_id));--> statement-breakpoint
CREATE POLICY "case_event_app_visible_update" ON "case_event" AS RESTRICTIVE FOR UPDATE TO "gront_lys_app" USING (exists (select 1 from case_file c where c.school_id = case_event.school_id and c.id = case_event.case_id)) WITH CHECK (exists (select 1 from case_file c where c.school_id = case_event.school_id and c.id = case_event.case_id));--> statement-breakpoint
CREATE POLICY "case_event_app_visible_delete" ON "case_event" AS RESTRICTIVE FOR DELETE TO "gront_lys_app" USING (exists (select 1 from case_file c where c.school_id = case_event.school_id and c.id = case_event.case_id));--> statement-breakpoint
CREATE POLICY "case_file_app_visible_select" ON "case_file" AS RESTRICTIVE FOR SELECT TO "gront_lys_app" USING (app_case_visible(id, owner_member_id, audience, class_code));--> statement-breakpoint
CREATE POLICY "case_file_app_visible_update" ON "case_file" AS RESTRICTIVE FOR UPDATE TO "gront_lys_app" USING (app_case_visible(id, owner_member_id, audience, class_code)) WITH CHECK (app_case_visible(id, owner_member_id, audience, class_code));--> statement-breakpoint
CREATE POLICY "case_person_app_visible_select" ON "case_person" AS RESTRICTIVE FOR SELECT TO "gront_lys_app" USING (exists (select 1 from case_file c where c.school_id = case_person.school_id and c.id = case_person.case_id));--> statement-breakpoint
CREATE POLICY "case_person_app_visible_update" ON "case_person" AS RESTRICTIVE FOR UPDATE TO "gront_lys_app" USING (exists (select 1 from case_file c where c.school_id = case_person.school_id and c.id = case_person.case_id)) WITH CHECK (exists (select 1 from case_file c where c.school_id = case_person.school_id and c.id = case_person.case_id));--> statement-breakpoint
CREATE POLICY "case_person_app_visible_delete" ON "case_person" AS RESTRICTIVE FOR DELETE TO "gront_lys_app" USING (exists (select 1 from case_file c where c.school_id = case_person.school_id and c.id = case_person.case_id));--> statement-breakpoint
CREATE POLICY "case_section_app_visible_select" ON "case_section" AS RESTRICTIVE FOR SELECT TO "gront_lys_app" USING (exists (select 1 from case_file c where c.school_id = case_section.school_id and c.id = case_section.case_id));--> statement-breakpoint
CREATE POLICY "case_section_app_visible_insert" ON "case_section" AS RESTRICTIVE FOR INSERT TO "gront_lys_app" WITH CHECK (exists (select 1 from case_file c where c.school_id = case_section.school_id and c.id = case_section.case_id));--> statement-breakpoint
CREATE POLICY "case_section_app_visible_update" ON "case_section" AS RESTRICTIVE FOR UPDATE TO "gront_lys_app" USING (exists (select 1 from case_file c where c.school_id = case_section.school_id and c.id = case_section.case_id)) WITH CHECK (exists (select 1 from case_file c where c.school_id = case_section.school_id and c.id = case_section.case_id));--> statement-breakpoint
CREATE POLICY "case_section_app_visible_delete" ON "case_section" AS RESTRICTIVE FOR DELETE TO "gront_lys_app" USING (exists (select 1 from case_file c where c.school_id = case_section.school_id and c.id = case_section.case_id));--> statement-breakpoint
CREATE POLICY "deputy_area_assignment_app_all" ON "deputy_area_assignment" AS PERMISSIVE FOR ALL TO "gront_lys_app" USING (school_id = app_school_id()) WITH CHECK (school_id = app_school_id());--> statement-breakpoint
CREATE POLICY "deputy_area_assignment_app_open_insert" ON "deputy_area_assignment" AS RESTRICTIVE FOR INSERT TO "gront_lys_app" WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "deputy_area_assignment_app_open_update" ON "deputy_area_assignment" AS RESTRICTIVE FOR UPDATE TO "gront_lys_app" USING (not app_school_is_closed()) WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "deputy_area_assignment_app_open_delete" ON "deputy_area_assignment" AS RESTRICTIVE FOR DELETE TO "gront_lys_app" USING (not app_school_is_closed());--> statement-breakpoint
ALTER TABLE "deputy_area_assignment" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER deputy_area_assignment_touch BEFORE UPDATE ON "deputy_area_assignment"
  FOR EACH ROW EXECUTE FUNCTION app_touch_row();
--> statement-breakpoint
-- History is kept (#38 reads it): an assignment ends, it is never deleted.
GRANT SELECT, INSERT ON "deputy_area_assignment" TO gront_lys_app;
--> statement-breakpoint
GRANT UPDATE (ended_on) ON "deputy_area_assignment" TO gront_lys_app;
--> statement-breakpoint
GRANT UPDATE (audience) ON "case_file" TO gront_lys_app;
