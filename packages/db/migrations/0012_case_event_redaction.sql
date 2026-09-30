ALTER TABLE "case_event" ADD CONSTRAINT "case_event_redaction_complete" CHECK ((redacted_at is null and redacted_by_member_id is null and redaction_reason is null) or (redacted_at is not null and redacted_by_member_id is not null and redaction_reason is not null and reason is null and (not (kind in ('created', 'title_changed', 'note_added', 'entry_added', 'section_saved')) or body is null)));--> statement-breakpoint
-- Every UPDATE is refused unless it is exactly one redaction: all three redaction columns set
-- on an unredacted event, the reason cleared, the body cleared for a free text kind (the same
-- list as redactableKinds in @gront-lys/core) and unchanged for any other, and nothing else
-- touched but updated_at and version, which the touch trigger bumps after this one.
CREATE OR REPLACE FUNCTION case_event_append_only() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF old.redacted_at IS NULL
    AND new.redacted_at IS NOT NULL
    AND new.redacted_by_member_id IS NOT NULL
    AND new.redaction_reason IS NOT NULL
    AND new.reason IS NULL
    -- In parentheses: plpgsql would end the IF condition at the CASE's own THEN.
    AND (CASE
      WHEN old.kind IN ('created', 'title_changed', 'note_added', 'entry_added', 'section_saved')
        THEN new.body IS NULL
      ELSE new.body IS NOT DISTINCT FROM old.body
    END)
    AND (new.id, new.school_id, new.created_at, new.case_id, new.kind, new.actor_kind,
         new.actor_member_id, new.section_key, new.corrects_event_id, new.updated_at, new.version)
      IS NOT DISTINCT FROM
        (old.id, old.school_id, old.created_at, old.case_id, old.kind, old.actor_kind,
         old.actor_member_id, old.section_key, old.corrects_event_id, old.updated_at, old.version)
  THEN
    RETURN new;
  END IF;
  RAISE EXCEPTION 'case_event_append_only: timeline events are never changed, only redacted'
    USING ERRCODE = 'check_violation', CONSTRAINT = 'case_event_append_only', TABLE = 'case_event';
END
$$;
--> statement-breakpoint
-- The trigger narrows these to a redaction.
GRANT UPDATE (body, reason, redacted_at, redacted_by_member_id, redaction_reason)
  ON "case_event" TO gront_lys_app;
