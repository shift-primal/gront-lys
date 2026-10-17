ALTER TABLE "case_counter" DROP CONSTRAINT "case_counter_type_valid";--> statement-breakpoint
ALTER TABLE "case_event" DROP CONSTRAINT "case_event_kind_valid";--> statement-breakpoint
ALTER TABLE "case_file" DROP CONSTRAINT "case_file_type_valid";--> statement-breakpoint
ALTER TABLE "case_file" DROP CONSTRAINT "case_file_type_step";--> statement-breakpoint
ALTER TABLE "case_file" DROP CONSTRAINT "case_file_type_category";--> statement-breakpoint
ALTER TABLE "case_link" ADD COLUMN "source_event_id" uuid;--> statement-breakpoint
-- Moved above the foreign key by hand: the key it references must exist first.
ALTER TABLE "case_event" ADD CONSTRAINT "case_event_case_id_unique" UNIQUE("school_id","case_id","id");--> statement-breakpoint
ALTER TABLE "case_link" ADD CONSTRAINT "case_link_source_event_fk" FOREIGN KEY ("school_id","to_case_id","source_event_id") REFERENCES "public"."case_event"("school_id","case_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "case_file_type_due_idx" ON "case_file" USING btree ("school_id","type","due_on","number");--> statement-breakpoint
CREATE UNIQUE INDEX "case_link_source_event_unique" ON "case_link" USING btree ("school_id","to_case_id","source_event_id") WHERE source_event_id is not null;--> statement-breakpoint
ALTER TABLE "case_counter" ADD CONSTRAINT "case_counter_type_valid" CHECK (type in ('deviation', 'follow_up', 'meeting'));--> statement-breakpoint
ALTER TABLE "case_event" ADD CONSTRAINT "case_event_kind_valid" CHECK (kind in ('created', 'step_changed', 'closed', 'cancelled', 'reopened', 'title_changed', 'severity_changed', 'owner_changed', 'class_changed', 'due_set', 'due_changed', 'note_added', 'entry_added', 'section_saved', 'person_added', 'person_removed', 'audience_changed', 'entry_shared', 'entry_unshared', 'category_changed', 'link_added', 'link_removed', 'minutes_read'));--> statement-breakpoint
ALTER TABLE "case_file" ADD CONSTRAINT "case_file_type_valid" CHECK (type in ('deviation', 'follow_up', 'meeting'));--> statement-breakpoint
ALTER TABLE "case_file" ADD CONSTRAINT "case_file_type_step" CHECK ((type, step, stage) in (('deviation', 'reported', 'new'), ('deviation', 'handling', 'in_progress'), ('deviation', 'closed', 'closed'), ('deviation', 'cancelled', 'cancelled'), ('follow_up', 'open', 'new'), ('follow_up', 'in_progress', 'in_progress'), ('follow_up', 'for_control', 'in_progress'), ('follow_up', 'closed', 'closed'), ('follow_up', 'cancelled', 'cancelled'), ('meeting', 'planned', 'new'), ('meeting', 'held', 'in_progress'), ('meeting', 'closed', 'closed'), ('meeting', 'cancelled', 'cancelled')));--> statement-breakpoint
ALTER TABLE "case_file" ADD CONSTRAINT "case_file_type_category" CHECK (category is null or (type, category) in (('deviation', 'vehicle_incident'), ('deviation', 'equipment'), ('deviation', 'student_incident'), ('deviation', 'broken_routine'), ('deviation', 'near_miss'), ('deviation', 'other'), ('follow_up', 'training_guidance'), ('follow_up', 'process_change'), ('follow_up', 'documentation'), ('follow_up', 'equipment'), ('follow_up', 'other'), ('meeting', 'guidance'), ('meeting', 'follow_up'), ('meeting', 'debrief'), ('meeting', 'clarification'), ('meeting', 'escalated_deviation'), ('meeting', 'all_staff'), ('meeting', 'other')));--> statement-breakpoint
ALTER TABLE "case_link" ADD CONSTRAINT "case_link_source_kind" CHECK (source_event_id is null or kind = 'created_from');--> statement-breakpoint
-- Hand written below (spec 0020, AC-8, AC-9). Which decisions of one meeting already have their
-- follow up, past RLS, so a viewer who cannot see a follow up still gets the right answer: the
-- linked `source_event_id`s of `created_from` links pointing to this case in the current school,
-- and nothing else (no case ids, titles or counts). Only for a meeting the caller may see
-- (`app_case_visible`, the same rule as `case_file`'s RLS), so a hidden case's id answers nothing.
CREATE FUNCTION app_decision_linked(p_case_id uuid) RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
  AS $$
    select l.source_event_id
    from public.case_link l
    join public.case_file c on c.school_id = l.school_id and c.id = l.to_case_id
    where l.school_id = public.app_school_id()
      and l.to_case_id = p_case_id
      and l.kind = 'created_from'
      and l.source_event_id is not null
      and public.app_case_visible(c.id, c.owner_member_id, c.audience, c.class_code)
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_decision_linked(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_decision_linked(uuid) TO gront_lys_app;
