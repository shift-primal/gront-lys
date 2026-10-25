-- Issue 236: a plan printout records whether its executions came along, in with_notes. Older
-- plan_printed rows keep null (they all had them); a case printout still always sets it.
ALTER TABLE "audit_event" DROP CONSTRAINT "audit_event_subject_by_kind";--> statement-breakpoint
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_subject_by_kind" CHECK ((subject_member_id is not null) = (kind = 'teacher_card_viewed')
          and (subject_plan_id is not null) = (kind = 'plan_printed')
          and (subject_case_id is not null) = (kind = 'case_printed')
          and (kind <> 'case_printed' or with_notes is not null)
          and (with_notes is null or kind in ('case_printed', 'plan_printed'))
          and (subject_change_notice_id is null or kind = 'change_notice_printed'));