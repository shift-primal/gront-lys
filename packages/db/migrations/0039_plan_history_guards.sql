-- Spec 0025 milestone 2, and issue 167's findings on milestone 1's tables.
-- A history line names a line of its own plan, and an execution on its own line: the keys first,
-- then the foreign keys through them.
ALTER TABLE "plan_execution" ADD CONSTRAINT "plan_execution_line_scope_key" UNIQUE("school_id","line_id","id");--> statement-breakpoint
ALTER TABLE "plan_line" ADD CONSTRAINT "plan_line_plan_scope_key" UNIQUE("school_id","plan_id","id");--> statement-breakpoint
ALTER TABLE "plan_event" DROP CONSTRAINT "plan_event_line_fk";
--> statement-breakpoint
ALTER TABLE "plan_event" DROP CONSTRAINT "plan_event_execution_fk";
--> statement-breakpoint
ALTER TABLE "plan_event" ADD CONSTRAINT "plan_event_line_fk" FOREIGN KEY ("school_id","plan_id","line_id") REFERENCES "public"."plan_line"("school_id","plan_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_event" ADD CONSTRAINT "plan_event_execution_fk" FOREIGN KEY ("school_id","line_id","execution_id") REFERENCES "public"."plan_execution"("school_id","line_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_event" ADD CONSTRAINT "plan_event_execution_on_line" CHECK (execution_id is null or line_id is not null);--> statement-breakpoint
ALTER POLICY "annual_plan_app_select" ON "annual_plan" TO gront_lys_app USING (school_id = app_school_id() and (app_actor_is_faglig_leder() or exists (select 1 from member m where m.school_id = annual_plan.school_id and m.user_id = app_user_id() and m.status = 'active' and m.role in ('teacher', 'deputy_lead'))));
--> statement-breakpoint
-- Hand written: the acting member, as the plan policies ask for it, is an active member only.
-- withSchool opens a school only for an active member today; this is defence in depth.
CREATE OR REPLACE FUNCTION app_actor_member_id() RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
  AS $$
    select m.id from public.member m
    where m.school_id = public.app_school_id() and m.user_id = public.app_user_id()
      and m.status = 'active'
  $$;
