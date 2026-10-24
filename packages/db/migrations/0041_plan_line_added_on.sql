-- Spec 0033, AC-3: the Oslo day a line was added, so a line is never overdue for a period that had
-- ended by then. Filled from the line's first `line_added` event; the app writes it on insert and
-- never updates it (no UPDATE grant on the column). The touch trigger stays off for the fill, so
-- no line's version moves.
ALTER TABLE "plan_line" ADD COLUMN "added_on" date;
--> statement-breakpoint
ALTER TABLE "plan_line" DISABLE TRIGGER plan_line_touch;
--> statement-breakpoint
UPDATE "plan_line" l SET "added_on" = coalesce(
  (SELECT (min(e.created_at) AT TIME ZONE 'Europe/Oslo')::date FROM "plan_event" e
    WHERE e.school_id = l.school_id AND e.line_id = l.id AND e.kind = 'line_added'),
  l.period_start);
--> statement-breakpoint
ALTER TABLE "plan_line" ENABLE TRIGGER plan_line_touch;
--> statement-breakpoint
ALTER TABLE "plan_line" ALTER COLUMN "added_on" SET NOT NULL;
