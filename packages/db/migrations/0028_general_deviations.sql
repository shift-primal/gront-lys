ALTER TABLE "case_event" DROP CONSTRAINT "case_event_kind_valid";--> statement-breakpoint
ALTER TABLE "case_file" ADD COLUMN "category" text;--> statement-breakpoint
ALTER TABLE "case_event" ADD CONSTRAINT "case_event_kind_valid" CHECK (kind in ('created', 'step_changed', 'closed', 'cancelled', 'reopened', 'title_changed', 'severity_changed', 'owner_changed', 'class_changed', 'due_set', 'due_changed', 'note_added', 'entry_added', 'section_saved', 'person_added', 'person_removed', 'audience_changed', 'entry_shared', 'entry_unshared', 'category_changed'));--> statement-breakpoint
ALTER TABLE "case_file" ADD CONSTRAINT "case_file_type_category" CHECK (category is null or (type, category) in (('deviation', 'vehicle_incident'), ('deviation', 'equipment'), ('deviation', 'student_incident'), ('deviation', 'broken_routine'), ('deviation', 'near_miss'), ('deviation', 'other')));--> statement-breakpoint
-- Hand written below (spec 0018, AC-1). INSERT on case_file is already table wide (0009); the
-- category changes through `changeCategory`, which `can` keeps for leaders.
GRANT UPDATE (category) ON "case_file" TO gront_lys_app;
