CREATE TABLE "case_link" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"school_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"from_case_id" uuid NOT NULL,
	"to_case_id" uuid NOT NULL,
	"kind" text NOT NULL,
	CONSTRAINT "case_link_school_scope_key" UNIQUE("school_id","id"),
	CONSTRAINT "case_link_unique" UNIQUE("school_id","from_case_id","to_case_id"),
	CONSTRAINT "case_link_kind_valid" CHECK (kind in ('created_from', 'related')),
	CONSTRAINT "case_link_not_self" CHECK (from_case_id <> to_case_id)
);
--> statement-breakpoint
ALTER TABLE "case_link" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "case_counter" DROP CONSTRAINT "case_counter_type_valid";--> statement-breakpoint
ALTER TABLE "case_event" DROP CONSTRAINT "case_event_kind_valid";--> statement-breakpoint
ALTER TABLE "case_file" DROP CONSTRAINT "case_file_type_valid";--> statement-breakpoint
ALTER TABLE "case_file" DROP CONSTRAINT "case_file_type_step";--> statement-breakpoint
ALTER TABLE "case_file" DROP CONSTRAINT "case_file_type_category";--> statement-breakpoint
ALTER TABLE "case_person" DROP CONSTRAINT "case_person_role_valid";--> statement-breakpoint
ALTER TABLE "case_link" ADD CONSTRAINT "case_link_school_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_link" ADD CONSTRAINT "case_link_from_fk" FOREIGN KEY ("school_id","from_case_id") REFERENCES "public"."case_file"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_link" ADD CONSTRAINT "case_link_to_fk" FOREIGN KEY ("school_id","to_case_id") REFERENCES "public"."case_file"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "case_link_to_idx" ON "case_link" USING btree ("school_id","to_case_id");--> statement-breakpoint
CREATE INDEX "case_person_member_role_idx" ON "case_person" USING btree ("school_id","member_id","role");--> statement-breakpoint
ALTER TABLE "case_counter" ADD CONSTRAINT "case_counter_type_valid" CHECK (type in ('deviation', 'follow_up'));--> statement-breakpoint
ALTER TABLE "case_event" ADD CONSTRAINT "case_event_kind_valid" CHECK (kind in ('created', 'step_changed', 'closed', 'cancelled', 'reopened', 'title_changed', 'severity_changed', 'owner_changed', 'class_changed', 'due_set', 'due_changed', 'note_added', 'entry_added', 'section_saved', 'person_added', 'person_removed', 'audience_changed', 'entry_shared', 'entry_unshared', 'category_changed', 'link_added', 'link_removed'));--> statement-breakpoint
ALTER TABLE "case_file" ADD CONSTRAINT "case_file_type_valid" CHECK (type in ('deviation', 'follow_up'));--> statement-breakpoint
ALTER TABLE "case_file" ADD CONSTRAINT "case_file_type_step" CHECK ((type, step, stage) in (('deviation', 'reported', 'new'), ('deviation', 'handling', 'in_progress'), ('deviation', 'closed', 'closed'), ('deviation', 'cancelled', 'cancelled'), ('follow_up', 'open', 'new'), ('follow_up', 'in_progress', 'in_progress'), ('follow_up', 'for_control', 'in_progress'), ('follow_up', 'closed', 'closed'), ('follow_up', 'cancelled', 'cancelled')));--> statement-breakpoint
ALTER TABLE "case_file" ADD CONSTRAINT "case_file_type_category" CHECK (category is null or (type, category) in (('deviation', 'vehicle_incident'), ('deviation', 'equipment'), ('deviation', 'student_incident'), ('deviation', 'broken_routine'), ('deviation', 'near_miss'), ('deviation', 'other'), ('follow_up', 'training_guidance'), ('follow_up', 'process_change'), ('follow_up', 'documentation'), ('follow_up', 'equipment'), ('follow_up', 'other')));--> statement-breakpoint
ALTER TABLE "case_person" ADD CONSTRAINT "case_person_role_valid" CHECK (role in ('reporter', 'affected', 'participant', 'observer', 'observed', 'controller'));--> statement-breakpoint
CREATE POLICY "case_link_app_all" ON "case_link" AS PERMISSIVE FOR ALL TO "gront_lys_app" USING (school_id = app_school_id()) WITH CHECK (school_id = app_school_id());--> statement-breakpoint
CREATE POLICY "case_link_app_open_insert" ON "case_link" AS RESTRICTIVE FOR INSERT TO "gront_lys_app" WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "case_link_app_open_update" ON "case_link" AS RESTRICTIVE FOR UPDATE TO "gront_lys_app" USING (not app_school_is_closed()) WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "case_link_app_open_delete" ON "case_link" AS RESTRICTIVE FOR DELETE TO "gront_lys_app" USING (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "case_link_app_visible_select" ON "case_link" AS RESTRICTIVE FOR SELECT TO "gront_lys_app" USING (exists (select 1 from case_file c where c.school_id = case_link.school_id and c.id = case_link.from_case_id) and exists (select 1 from case_file c where c.school_id = case_link.school_id and c.id = case_link.to_case_id));--> statement-breakpoint
CREATE POLICY "case_link_app_visible_insert" ON "case_link" AS RESTRICTIVE FOR INSERT TO "gront_lys_app" WITH CHECK (exists (select 1 from case_file c where c.school_id = case_link.school_id and c.id = case_link.from_case_id) and exists (select 1 from case_file c where c.school_id = case_link.school_id and c.id = case_link.to_case_id));--> statement-breakpoint
CREATE POLICY "case_link_app_visible_delete" ON "case_link" AS RESTRICTIVE FOR DELETE TO "gront_lys_app" USING (exists (select 1 from case_file c where c.school_id = case_link.school_id and c.id = case_link.from_case_id) and exists (select 1 from case_file c where c.school_id = case_link.school_id and c.id = case_link.to_case_id) and kind = 'related');--> statement-breakpoint
-- Hand written below (spec 0019, AC-9). FORCE is defence in depth, as on every RLS table.
ALTER TABLE "case_link" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER case_link_touch BEFORE UPDATE ON "case_link"
  FOR EACH ROW EXECUTE FUNCTION app_touch_row();
--> statement-breakpoint
-- A link is written and read, never changed: no UPDATE. DELETE reaches only a `related` link
-- (#27), both ends visible, through the restrictive policy above. Nothing for the platform role.
GRANT SELECT, INSERT, DELETE ON "case_link" TO gront_lys_app;
