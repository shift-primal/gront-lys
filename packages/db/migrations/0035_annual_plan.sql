CREATE TABLE "annual_plan" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"school_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"year" smallint NOT NULL,
	"lock_on" date NOT NULL,
	"method" text,
	"closed_at" timestamp with time zone,
	"closed_by_member_id" uuid,
	CONSTRAINT "annual_plan_school_scope_key" UNIQUE("school_id","id"),
	CONSTRAINT "annual_plan_year_range" CHECK (year between 2020 and 2100),
	CONSTRAINT "annual_plan_lock_in_year" CHECK (extract(year from lock_on) = year),
	CONSTRAINT "annual_plan_method_length" CHECK (method is null or char_length(btrim(method)) between 1 and 4000),
	CONSTRAINT "annual_plan_closed_complete" CHECK ((closed_at is null) = (closed_by_member_id is null))
);
--> statement-breakpoint
ALTER TABLE "annual_plan" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "plan_event" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"school_id" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"plan_id" uuid NOT NULL,
	"line_id" uuid,
	"execution_id" uuid,
	"kind" text NOT NULL,
	"body" jsonb,
	"reason" text,
	"actor_member_id" uuid NOT NULL,
	"redacted_at" timestamp with time zone,
	"redacted_by_member_id" uuid,
	"redaction_reason" text,
	CONSTRAINT "plan_event_school_scope_key" UNIQUE("school_id","id"),
	CONSTRAINT "plan_event_kind_valid" CHECK (kind in ('plan_created', 'method_saved', 'lock_moved', 'line_added', 'line_changed', 'line_removed', 'execution_added', 'execution_withdrawn', 'execution_confirmed', 'gap_reason_set', 'plan_closed', 'plan_reopened')),
	CONSTRAINT "plan_event_body_object" CHECK (body is null or (jsonb_typeof(body) = 'object' and octet_length(body::text) <= 65536)),
	CONSTRAINT "plan_event_reason_length" CHECK (reason is null or char_length(btrim(reason)) between 1 and 1000),
	CONSTRAINT "plan_event_redaction_reason_length" CHECK (redaction_reason is null or char_length(btrim(redaction_reason)) between 1 and 1000),
	CONSTRAINT "plan_event_reason_required" CHECK (not (kind in ('execution_withdrawn', 'plan_reopened')) or reason is not null or redacted_at is not null),
	CONSTRAINT "plan_event_redaction_complete" CHECK ((redacted_at is null and redacted_by_member_id is null and redaction_reason is null) or (redacted_at is not null and redacted_by_member_id is not null and redaction_reason is not null and reason is null and body is null))
);
--> statement-breakpoint
ALTER TABLE "plan_event" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "plan_execution" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"school_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"line_id" uuid NOT NULL,
	"done_on" date NOT NULL,
	"method" text NOT NULL,
	"hospitering_case_id" uuid,
	"note" text NOT NULL,
	"performed_by_member_id" uuid NOT NULL,
	"co_present_member_id" uuid,
	"teacher_confirmed_at" timestamp with time zone,
	"withdrawn_at" timestamp with time zone,
	"withdrawn_reason" text,
	CONSTRAINT "plan_execution_school_scope_key" UNIQUE("school_id","id"),
	CONSTRAINT "plan_execution_method_valid" CHECK (method in ('lesson_observation', 'conversation', 'records_review', 'other')),
	CONSTRAINT "plan_execution_note_length" CHECK (note is null or char_length(btrim(note)) between 1 and 4000),
	CONSTRAINT "plan_execution_withdrawn_reason_length" CHECK (withdrawn_reason is null or char_length(btrim(withdrawn_reason)) between 1 and 1000),
	CONSTRAINT "plan_execution_withdrawn_complete" CHECK ((withdrawn_at is null) = (withdrawn_reason is null)),
	CONSTRAINT "plan_execution_hospitering_method" CHECK (hospitering_case_id is null or method = 'lesson_observation')
);
--> statement-breakpoint
ALTER TABLE "plan_execution" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "plan_line" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"school_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"plan_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"class_code" text,
	"topic" text NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"purpose" text NOT NULL,
	"source" text NOT NULL,
	"comment" text,
	"removed_at" timestamp with time zone,
	"gap_reason" text,
	CONSTRAINT "plan_line_school_scope_key" UNIQUE("school_id","id"),
	CONSTRAINT "plan_line_kind_valid" CHECK (kind in ('guidance', 'control', 'both')),
	CONSTRAINT "plan_line_purpose_valid" CHECK (purpose in ('routine', 'new_teacher', 'follow_up', 'other')),
	CONSTRAINT "plan_line_source_valid" CHECK (source in ('last_year', 'new_teacher', 'by_hand')),
	CONSTRAINT "plan_line_topic_length" CHECK (topic is null or char_length(btrim(topic)) between 1 and 200),
	CONSTRAINT "plan_line_comment_length" CHECK (comment is null or char_length(btrim(comment)) between 1 and 1000),
	CONSTRAINT "plan_line_gap_reason_length" CHECK (gap_reason is null or char_length(btrim(gap_reason)) between 1 and 1000),
	CONSTRAINT "plan_line_period_months" CHECK (period_start = date_trunc('month', period_start)::date and period_end = (date_trunc('month', period_end) + interval '1 month - 1 day')::date),
	CONSTRAINT "plan_line_period_order" CHECK (period_start <= period_end and extract(year from period_start) = extract(year from period_end))
);
--> statement-breakpoint
ALTER TABLE "plan_line" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "annual_plan" ADD CONSTRAINT "annual_plan_school_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "annual_plan" ADD CONSTRAINT "annual_plan_closed_by_fk" FOREIGN KEY ("school_id","closed_by_member_id") REFERENCES "public"."member"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_event" ADD CONSTRAINT "plan_event_school_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_event" ADD CONSTRAINT "plan_event_plan_fk" FOREIGN KEY ("school_id","plan_id") REFERENCES "public"."annual_plan"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_event" ADD CONSTRAINT "plan_event_line_fk" FOREIGN KEY ("school_id","line_id") REFERENCES "public"."plan_line"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_event" ADD CONSTRAINT "plan_event_execution_fk" FOREIGN KEY ("school_id","execution_id") REFERENCES "public"."plan_execution"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_event" ADD CONSTRAINT "plan_event_actor_fk" FOREIGN KEY ("school_id","actor_member_id") REFERENCES "public"."member"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_event" ADD CONSTRAINT "plan_event_redacted_by_fk" FOREIGN KEY ("school_id","redacted_by_member_id") REFERENCES "public"."member"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_execution" ADD CONSTRAINT "plan_execution_school_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_execution" ADD CONSTRAINT "plan_execution_line_fk" FOREIGN KEY ("school_id","line_id") REFERENCES "public"."plan_line"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_execution" ADD CONSTRAINT "plan_execution_performed_by_fk" FOREIGN KEY ("school_id","performed_by_member_id") REFERENCES "public"."member"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_execution" ADD CONSTRAINT "plan_execution_co_present_fk" FOREIGN KEY ("school_id","co_present_member_id") REFERENCES "public"."member"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_execution" ADD CONSTRAINT "plan_execution_hospitering_fk" FOREIGN KEY ("school_id","hospitering_case_id") REFERENCES "public"."case_file"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_line" ADD CONSTRAINT "plan_line_school_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_line" ADD CONSTRAINT "plan_line_plan_fk" FOREIGN KEY ("school_id","plan_id") REFERENCES "public"."annual_plan"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_line" ADD CONSTRAINT "plan_line_member_fk" FOREIGN KEY ("school_id","member_id") REFERENCES "public"."member"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_line" ADD CONSTRAINT "plan_line_class_fk" FOREIGN KEY ("class_code") REFERENCES "public"."licence_class"("code") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "annual_plan_year_unique" ON "annual_plan" USING btree ("school_id","year");--> statement-breakpoint
CREATE INDEX "plan_event_line_idx" ON "plan_event" USING btree ("school_id","line_id","created_at","id");--> statement-breakpoint
CREATE INDEX "plan_event_plan_idx" ON "plan_event" USING btree ("school_id","plan_id","created_at","id");--> statement-breakpoint
CREATE INDEX "plan_event_execution_idx" ON "plan_event" USING btree ("school_id","execution_id");--> statement-breakpoint
CREATE UNIQUE INDEX "plan_execution_hospitering_unique" ON "plan_execution" USING btree ("school_id","hospitering_case_id") WHERE hospitering_case_id is not null and withdrawn_at is null;--> statement-breakpoint
CREATE INDEX "plan_execution_line_idx" ON "plan_execution" USING btree ("school_id","line_id");--> statement-breakpoint
CREATE INDEX "plan_execution_co_present_idx" ON "plan_execution" USING btree ("school_id","co_present_member_id") WHERE co_present_member_id is not null;--> statement-breakpoint
CREATE INDEX "plan_line_plan_member_idx" ON "plan_line" USING btree ("school_id","plan_id","member_id");--> statement-breakpoint
CREATE INDEX "plan_line_member_idx" ON "plan_line" USING btree ("school_id","member_id");--> statement-breakpoint
-- Hand written (spec 0025, AC-17): the questions the plan policies ask, answered past the other
-- plan tables' policies so no policy reads a table whose policy reads it back. Each looks only in
-- the school in context and only at the acting member; none returns a row, only yes or no.
CREATE FUNCTION app_actor_member_id() RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
  AS $$
    select m.id from public.member m
    where m.school_id = public.app_school_id() and m.user_id = public.app_user_id()
  $$;
--> statement-breakpoint
-- The line is the acting member's own.
CREATE FUNCTION app_plan_line_owned(p_line_id uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
  AS $$
    select exists (
      select 1 from public.plan_line l
      where l.school_id = public.app_school_id() and l.id = p_line_id
        and l.member_id = public.app_actor_member_id()
    )
  $$;
--> statement-breakpoint
-- An execution on the line names the acting member present (AC-11: "Der du var med").
CREATE FUNCTION app_plan_line_present(p_line_id uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
  AS $$
    select exists (
      select 1 from public.plan_execution e
      where e.school_id = public.app_school_id() and e.line_id = p_line_id
        and e.co_present_member_id = public.app_actor_member_id()
    )
  $$;
--> statement-breakpoint
-- The execution is on one of the acting member's own lines.
CREATE FUNCTION app_plan_execution_owned(p_execution_id uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
  AS $$
    select exists (
      select 1 from public.plan_execution e
      join public.plan_line l on l.school_id = e.school_id and l.id = e.line_id
      where e.school_id = public.app_school_id() and e.id = p_execution_id
        and l.member_id = public.app_actor_member_id()
    )
  $$;
--> statement-breakpoint
-- The execution names the acting member present.
CREATE FUNCTION app_plan_execution_present(p_execution_id uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
  AS $$
    select exists (
      select 1 from public.plan_execution e
      where e.school_id = public.app_school_id() and e.id = p_execution_id
        and e.co_present_member_id = public.app_actor_member_id()
    )
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_actor_member_id() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_plan_line_owned(uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_plan_line_present(uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_plan_execution_owned(uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_plan_execution_present(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_actor_member_id() TO gront_lys_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_plan_line_owned(uuid) TO gront_lys_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_plan_line_present(uuid) TO gront_lys_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_plan_execution_owned(uuid) TO gront_lys_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_plan_execution_present(uuid) TO gront_lys_app;
--> statement-breakpoint
CREATE POLICY "annual_plan_app_select" ON "annual_plan" AS PERMISSIVE FOR SELECT TO "gront_lys_app" USING (school_id = app_school_id() and (app_actor_is_faglig_leder() or exists (select 1 from member m where m.school_id = annual_plan.school_id and m.user_id = app_user_id() and m.role in ('teacher', 'deputy_lead'))));--> statement-breakpoint
CREATE POLICY "annual_plan_app_insert" ON "annual_plan" AS PERMISSIVE FOR INSERT TO "gront_lys_app" WITH CHECK (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "annual_plan_app_update" ON "annual_plan" AS PERMISSIVE FOR UPDATE TO "gront_lys_app" USING (school_id = app_school_id() and app_actor_is_faglig_leder()) WITH CHECK (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "annual_plan_app_open_insert" ON "annual_plan" AS RESTRICTIVE FOR INSERT TO "gront_lys_app" WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "annual_plan_app_open_update" ON "annual_plan" AS RESTRICTIVE FOR UPDATE TO "gront_lys_app" USING (not app_school_is_closed()) WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "annual_plan_app_open_delete" ON "annual_plan" AS RESTRICTIVE FOR DELETE TO "gront_lys_app" USING (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "plan_event_app_select" ON "plan_event" AS PERMISSIVE FOR SELECT TO "gront_lys_app" USING (school_id = app_school_id() and (app_actor_is_faglig_leder() or (line_id is not null and app_plan_line_owned(line_id)) or (execution_id is not null and app_plan_execution_present(execution_id))));--> statement-breakpoint
CREATE POLICY "plan_event_app_insert" ON "plan_event" AS PERMISSIVE FOR INSERT TO "gront_lys_app" WITH CHECK (school_id = app_school_id() and (app_actor_is_faglig_leder() or kind = 'execution_confirmed' and actor_member_id = app_actor_member_id() and execution_id is not null and app_plan_execution_owned(execution_id)));--> statement-breakpoint
CREATE POLICY "plan_event_app_open_insert" ON "plan_event" AS RESTRICTIVE FOR INSERT TO "gront_lys_app" WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "plan_event_app_open_update" ON "plan_event" AS RESTRICTIVE FOR UPDATE TO "gront_lys_app" USING (not app_school_is_closed()) WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "plan_event_app_open_delete" ON "plan_event" AS RESTRICTIVE FOR DELETE TO "gront_lys_app" USING (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "plan_execution_app_select" ON "plan_execution" AS PERMISSIVE FOR SELECT TO "gront_lys_app" USING (school_id = app_school_id() and (app_actor_is_faglig_leder() or co_present_member_id = app_actor_member_id() or app_plan_line_owned(line_id)));--> statement-breakpoint
CREATE POLICY "plan_execution_app_insert" ON "plan_execution" AS PERMISSIVE FOR INSERT TO "gront_lys_app" WITH CHECK (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "plan_execution_app_update" ON "plan_execution" AS PERMISSIVE FOR UPDATE TO "gront_lys_app" USING (school_id = app_school_id() and (app_actor_is_faglig_leder() or app_plan_line_owned(line_id))) WITH CHECK (school_id = app_school_id() and (app_actor_is_faglig_leder() or app_plan_line_owned(line_id)));--> statement-breakpoint
CREATE POLICY "plan_execution_app_open_insert" ON "plan_execution" AS RESTRICTIVE FOR INSERT TO "gront_lys_app" WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "plan_execution_app_open_update" ON "plan_execution" AS RESTRICTIVE FOR UPDATE TO "gront_lys_app" USING (not app_school_is_closed()) WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "plan_execution_app_open_delete" ON "plan_execution" AS RESTRICTIVE FOR DELETE TO "gront_lys_app" USING (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "plan_line_app_select" ON "plan_line" AS PERMISSIVE FOR SELECT TO "gront_lys_app" USING (school_id = app_school_id() and (app_actor_is_faglig_leder() or member_id = app_actor_member_id() or app_plan_line_present(id)));--> statement-breakpoint
CREATE POLICY "plan_line_app_insert" ON "plan_line" AS PERMISSIVE FOR INSERT TO "gront_lys_app" WITH CHECK (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "plan_line_app_update" ON "plan_line" AS PERMISSIVE FOR UPDATE TO "gront_lys_app" USING (school_id = app_school_id() and app_actor_is_faglig_leder()) WITH CHECK (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "plan_line_app_open_insert" ON "plan_line" AS RESTRICTIVE FOR INSERT TO "gront_lys_app" WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "plan_line_app_open_update" ON "plan_line" AS RESTRICTIVE FOR UPDATE TO "gront_lys_app" USING (not app_school_is_closed()) WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "plan_line_app_open_delete" ON "plan_line" AS RESTRICTIVE FOR DELETE TO "gront_lys_app" USING (not app_school_is_closed());
--> statement-breakpoint
-- Hand written below (spec 0025). FORCE is defence in depth, as on every RLS table.
ALTER TABLE "annual_plan" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "plan_line" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "plan_execution" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "plan_event" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER annual_plan_touch BEFORE UPDATE ON "annual_plan"
  FOR EACH ROW EXECUTE FUNCTION app_touch_row();
--> statement-breakpoint
CREATE TRIGGER plan_line_touch BEFORE UPDATE ON "plan_line"
  FOR EACH ROW EXECUTE FUNCTION app_touch_row();
--> statement-breakpoint
CREATE TRIGGER plan_execution_touch BEFORE UPDATE ON "plan_execution"
  FOR EACH ROW EXECUTE FUNCTION app_touch_row();
--> statement-breakpoint
CREATE TRIGGER plan_event_touch BEFORE UPDATE ON "plan_event"
  FOR EACH ROW EXECUTE FUNCTION app_touch_row();
--> statement-breakpoint
-- The policies above decide who. The columns decide what: a line never changes its teacher or
-- plan (AC-6), an execution's record is never edited, only withdrawn or confirmed (AC-8, AC-10),
-- and the history is only read and appended to (AC-5). No DELETE on any of them, nothing for
-- the platform role.
GRANT SELECT, INSERT ON "annual_plan" TO gront_lys_app;
--> statement-breakpoint
GRANT UPDATE (lock_on, method, closed_at, closed_by_member_id) ON "annual_plan" TO gront_lys_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON "plan_line" TO gront_lys_app;
--> statement-breakpoint
GRANT UPDATE (kind, class_code, topic, period_start, period_end, purpose, comment, removed_at,
  gap_reason) ON "plan_line" TO gront_lys_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON "plan_execution" TO gront_lys_app;
--> statement-breakpoint
GRANT UPDATE (teacher_confirmed_at, withdrawn_at, withdrawn_reason) ON "plan_execution"
  TO gront_lys_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON "plan_event" TO gront_lys_app;
--> statement-breakpoint
-- A removed line stays removed (AC-6); the leader adds a new one instead. On every role.
CREATE FUNCTION plan_line_removed_final() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF OLD.removed_at IS NOT NULL AND NEW.removed_at IS DISTINCT FROM OLD.removed_at THEN
    RAISE EXCEPTION 'plan_line_removed_final: a removed line is never restored'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'plan_line_removed_final',
        TABLE = 'plan_line';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER plan_line_removed_final BEFORE UPDATE ON "plan_line"
  FOR EACH ROW EXECUTE FUNCTION plan_line_removed_final();
--> statement-breakpoint
-- An office member never has a line (AC-3), on every role.
-- Insert only: a line's teacher never changes, and a member later made office keeps their old
-- lines removable and redactable.
CREATE TRIGGER teacher_record_role_check BEFORE INSERT ON "plan_line"
  FOR EACH ROW EXECUTE FUNCTION teacher_record_role_check();
--> statement-breakpoint
-- On the app role the leader withdraws an execution once, and the line's teacher confirms one
-- once, before any withdrawal (AC-8, AC-10, AC-17). The leader never confirms and the teacher
-- never withdraws; the grants keep every other column as it was. The guard runs before
-- app_touch_row (names sort), so `version` and `updated_at` are not compared. SECURITY INVOKER,
-- so the owner (the redaction function) is unaffected.
CREATE FUNCTION plan_execution_app_guard() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
DECLARE
  confirm boolean := NEW.teacher_confirmed_at IS DISTINCT FROM OLD.teacher_confirmed_at;
  withdraw boolean := (NEW.withdrawn_at, NEW.withdrawn_reason)
    IS DISTINCT FROM (OLD.withdrawn_at, OLD.withdrawn_reason);
BEGIN
  IF current_user <> 'gront_lys_app' THEN
    RETURN NEW;
  END IF;
  IF app_actor_is_faglig_leder() AND NOT confirm
    AND (NOT withdraw OR OLD.withdrawn_at IS NULL) THEN
    RETURN NEW;
  END IF;
  IF NOT app_actor_is_faglig_leder() AND NOT withdraw
    AND (NOT confirm OR (OLD.teacher_confirmed_at IS NULL AND OLD.withdrawn_at IS NULL))
    AND app_plan_line_owned(OLD.line_id) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'plan_execution_app_guard: an execution is only withdrawn or confirmed, once'
    USING ERRCODE = 'insufficient_privilege', TABLE = 'plan_execution';
END
$$;
--> statement-breakpoint
CREATE TRIGGER plan_execution_app_guard BEFORE UPDATE ON "plan_execution"
  FOR EACH ROW EXECUTE FUNCTION plan_execution_app_guard();
--> statement-breakpoint
-- On the app role, who performed an execution and who acted on an event is the acting member.
CREATE TRIGGER plan_execution_performer BEFORE INSERT ON "plan_execution"
  FOR EACH ROW EXECUTE FUNCTION app_confirmer_is_actor('performed_by_member_id');
--> statement-breakpoint
CREATE TRIGGER plan_event_actor BEFORE INSERT ON "plan_event"
  FOR EACH ROW EXECUTE FUNCTION app_confirmer_is_actor('actor_member_id');
--> statement-breakpoint
-- Every UPDATE is refused unless it is exactly one redaction of a kind that may carry free text
-- (the same list as redactablePlanEventKinds in @gront-lys/core): all three redaction columns
-- set on an unredacted event, the body and reason cleared, nothing else touched but updated_at
-- and version, which the touch trigger bumps after this one. Only the table's owner deletes, in
-- a transaction that set app.purge to on: the purge of a closed school. On every role.
CREATE FUNCTION plan_event_append_only() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF current_user = (select pg_get_userbyid(c.relowner) from pg_class c where c.oid = TG_RELID)
      AND current_setting('app.purge', true) = 'on' THEN
      RETURN OLD;
    END IF;
  ELSIF OLD.redacted_at IS NULL
    AND OLD.kind IN ('method_saved', 'line_added', 'line_changed', 'line_removed',
      'execution_added', 'execution_withdrawn', 'gap_reason_set', 'plan_reopened')
    AND NEW.redacted_at IS NOT NULL
    AND NEW.redacted_by_member_id IS NOT NULL
    AND NEW.redaction_reason IS NOT NULL
    AND NEW.reason IS NULL
    AND NEW.body IS NULL
    AND (NEW.id, NEW.school_id, NEW.created_at, NEW.plan_id, NEW.line_id, NEW.execution_id,
         NEW.kind, NEW.actor_member_id, NEW.updated_at, NEW.version)
      IS NOT DISTINCT FROM
        (OLD.id, OLD.school_id, OLD.created_at, OLD.plan_id, OLD.line_id, OLD.execution_id,
         OLD.kind, OLD.actor_member_id, OLD.updated_at, OLD.version)
  THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'plan_event_append_only: plan history is never changed, only redacted'
    USING ERRCODE = 'check_violation', CONSTRAINT = 'plan_event_append_only', TABLE = 'plan_event';
END
$$;
--> statement-breakpoint
CREATE TRIGGER plan_event_append_only BEFORE UPDATE OR DELETE ON "plan_event"
  FOR EACH ROW EXECUTE FUNCTION plan_event_append_only();
--> statement-breakpoint
-- "Fjern innhold" on a plan history line (AC-5): the only way the app role changes a history row
-- or an execution's note, so it has no UPDATE grant on either. Only the school's active faglig
-- leder, in an open school. In one statement list: the live free text the event carried becomes
-- "[Fjernet]" where it still holds that text (so a later edit is never overwritten), then the
-- event's body and reason are cleared. `p_at` is the app's `ctx.now`, never the database clock.
CREATE FUNCTION app_redact_plan_event(p_event_id uuid, p_reason text, p_at timestamptz)
  RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
  AS $$
DECLARE
  ev public.plan_event;
  marker constant text := '[Fjernet]';
BEGIN
  IF NOT public.app_actor_is_faglig_leder() OR public.app_school_is_closed() THEN
    RAISE EXCEPTION 'app_redact_plan_event: only the active faglig leder redacts'
      USING ERRCODE = 'insufficient_privilege', TABLE = 'plan_event';
  END IF;
  SELECT * INTO ev FROM public.plan_event e
    WHERE e.school_id = public.app_school_id() AND e.id = p_event_id
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'app_redact_plan_event: no such event'
      USING ERRCODE = 'no_data_found', TABLE = 'plan_event';
  END IF;
  CASE ev.kind
    WHEN 'execution_added' THEN
      UPDATE public.plan_execution SET note = marker
        WHERE school_id = ev.school_id AND id = ev.execution_id AND note = ev.body ->> 'note';
    WHEN 'execution_withdrawn' THEN
      UPDATE public.plan_execution SET withdrawn_reason = marker
        WHERE school_id = ev.school_id AND id = ev.execution_id AND withdrawn_reason = ev.reason;
    WHEN 'line_added' THEN
      UPDATE public.plan_line SET comment = marker
        WHERE school_id = ev.school_id AND id = ev.line_id AND comment = ev.body ->> 'comment';
      UPDATE public.plan_line SET topic = marker
        WHERE school_id = ev.school_id AND id = ev.line_id AND topic = ev.body ->> 'topic';
    WHEN 'line_changed' THEN
      UPDATE public.plan_line SET comment = marker
        WHERE school_id = ev.school_id AND id = ev.line_id
          AND comment = ev.body -> 'comment' ->> 'to';
      UPDATE public.plan_line SET topic = marker
        WHERE school_id = ev.school_id AND id = ev.line_id
          AND topic = ev.body -> 'topic' ->> 'to';
    WHEN 'gap_reason_set' THEN
      UPDATE public.plan_line SET gap_reason = marker
        WHERE school_id = ev.school_id AND id = ev.line_id
          AND gap_reason = ev.body -> 'gapReason' ->> 'to';
    WHEN 'method_saved' THEN
      UPDATE public.annual_plan SET method = marker
        WHERE school_id = ev.school_id AND id = ev.plan_id
          AND method = ev.body -> 'method' ->> 'to';
    ELSE
      NULL;
  END CASE;
  UPDATE public.plan_event
    SET body = NULL, reason = NULL, redacted_at = p_at,
      redacted_by_member_id = public.app_actor_member_id(), redaction_reason = p_reason
    WHERE school_id = ev.school_id AND id = ev.id;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_redact_plan_event(uuid, text, timestamptz) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_redact_plan_event(uuid, text, timestamptz) TO gront_lys_app;
