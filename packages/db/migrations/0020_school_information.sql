CREATE TABLE "class_offered" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"school_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"class_code" text NOT NULL,
	"offered_from" date NOT NULL,
	"tea_confirmed_on" date,
	"removed_on" date,
	"removal_reason" text,
	CONSTRAINT "class_offered_school_scope_key" UNIQUE("school_id","id"),
	CONSTRAINT "class_offered_removal_matches" CHECK ((removed_on is null) = (removal_reason is null)),
	CONSTRAINT "class_offered_removal_reason_length" CHECK (length(removal_reason) between 1 and 500),
	CONSTRAINT "class_offered_removed_after_start" CHECK (removed_on is null or removed_on >= offered_from)
);
--> statement-breakpoint
ALTER TABLE "class_offered" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "school_event" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"school_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"actor_member_id" uuid NOT NULL,
	"kind" text NOT NULL,
	CONSTRAINT "school_event_school_scope_key" UNIQUE("school_id","id"),
	CONSTRAINT "school_event_kind_valid" CHECK (kind in ('legal_name_changed', 'org_number_changed', 'place_of_business_changed'))
);
--> statement-breakpoint
ALTER TABLE "school_event" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "class_offered" ADD CONSTRAINT "class_offered_school_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_offered" ADD CONSTRAINT "class_offered_class_fk" FOREIGN KEY ("class_code") REFERENCES "public"."licence_class"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_event" ADD CONSTRAINT "school_event_school_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_event" ADD CONSTRAINT "school_event_actor_fk" FOREIGN KEY ("school_id","actor_member_id") REFERENCES "public"."member"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "class_offered_current_unique" ON "class_offered" USING btree ("school_id","class_code") WHERE removed_on is null;--> statement-breakpoint
CREATE INDEX "class_offered_period_idx" ON "class_offered" USING btree ("school_id","class_code","offered_from");--> statement-breakpoint
CREATE INDEX "school_event_school_idx" ON "school_event" USING btree ("school_id","created_at");--> statement-breakpoint
ALTER TABLE "school" ADD CONSTRAINT "school_visit_address_complete" CHECK ((visit_street is null and visit_postcode is null and visit_city is null) or (visit_street is not null and visit_postcode is not null and visit_city is not null));--> statement-breakpoint
ALTER TABLE "school" ADD CONSTRAINT "school_postal_address_complete" CHECK ((postal_street is null and postal_postcode is null and postal_city is null) or (postal_street is not null and postal_postcode is not null and postal_city is not null));--> statement-breakpoint
CREATE POLICY "class_offered_app_select" ON "class_offered" AS PERMISSIVE FOR SELECT TO "gront_lys_app" USING (school_id = app_school_id());--> statement-breakpoint
CREATE POLICY "class_offered_app_insert" ON "class_offered" AS PERMISSIVE FOR INSERT TO "gront_lys_app" WITH CHECK (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "class_offered_app_update" ON "class_offered" AS PERMISSIVE FOR UPDATE TO "gront_lys_app" USING (school_id = app_school_id() and app_actor_is_faglig_leder()) WITH CHECK (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "class_offered_app_open_insert" ON "class_offered" AS RESTRICTIVE FOR INSERT TO "gront_lys_app" WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "class_offered_app_open_update" ON "class_offered" AS RESTRICTIVE FOR UPDATE TO "gront_lys_app" USING (not app_school_is_closed()) WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "class_offered_app_open_delete" ON "class_offered" AS RESTRICTIVE FOR DELETE TO "gront_lys_app" USING (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "class_offered_app_current_update" ON "class_offered" AS RESTRICTIVE FOR UPDATE TO "gront_lys_app" USING (removed_on is null) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "school_event_app_select" ON "school_event" AS PERMISSIVE FOR SELECT TO "gront_lys_app" USING (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "school_event_app_insert" ON "school_event" AS PERMISSIVE FOR INSERT TO "gront_lys_app" WITH CHECK (school_id = app_school_id() and app_actor_is_faglig_leder());--> statement-breakpoint
CREATE POLICY "school_event_app_open_insert" ON "school_event" AS RESTRICTIVE FOR INSERT TO "gront_lys_app" WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "school_event_app_open_update" ON "school_event" AS RESTRICTIVE FOR UPDATE TO "gront_lys_app" USING (not app_school_is_closed()) WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "school_event_app_open_delete" ON "school_event" AS RESTRICTIVE FOR DELETE TO "gront_lys_app" USING (not app_school_is_closed());
--> statement-breakpoint
-- Hand written below (spec 0011). FORCE is defence in depth, as on every RLS table.
ALTER TABLE "class_offered" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "school_event" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER class_offered_touch BEFORE UPDATE ON "class_offered"
  FOR EACH ROW EXECUTE FUNCTION app_touch_row();
--> statement-breakpoint
CREATE TRIGGER school_event_touch BEFORE UPDATE ON "school_event"
  FOR EACH ROW EXECUTE FUNCTION app_touch_row();
--> statement-breakpoint
-- Every member reads their school's classes (#16 and #18); only the leader writes (the policies
-- above). No DELETE: a class added by mistake is removed with a reason. Once removed, a row never
-- changes again (class_offered_app_current_update), and only these three columns ever change.
GRANT SELECT, INSERT ON "class_offered" TO gront_lys_app;
--> statement-breakpoint
GRANT UPDATE (tea_confirmed_on, removed_on, removal_reason) ON "class_offered" TO gront_lys_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON "school_event" TO gront_lys_app;
--> statement-breakpoint
-- No role changes a row. Only the table's owner deletes, and only in a transaction that set
-- app.purge to on: the purge of a closed school, which deletes school_event before member.
CREATE OR REPLACE FUNCTION school_event_append_only() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND current_user = (select pg_get_userbyid(c.relowner) from pg_class c where c.oid = TG_RELID)
    AND current_setting('app.purge', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'school_event_append_only: school events are never changed or deleted'
    USING ERRCODE = 'check_violation', CONSTRAINT = 'school_event_append_only', TABLE = 'school_event';
END
$$;
--> statement-breakpoint
CREATE TRIGGER school_event_append_only BEFORE UPDATE OR DELETE ON "school_event"
  FOR EACH ROW EXECUTE FUNCTION school_event_append_only();
--> statement-breakpoint
-- The app role updates `school` only as the school's active faglig leder (spec 0011, AC-15). A
-- trigger, not a policy: a policy's USING also hides the row from `SELECT … FOR NO KEY UPDATE`,
-- which the invitee's accept needs (lockLeaderContext) before they are the active leader. Like
-- member_app_guard it is SECURITY INVOKER, so the platform and owner roles are unaffected. Unlike
-- it, there is no exception for an UPDATE that changes nothing: the app role's only UPDATE of
-- school is the leader's section save, which skips the write when nothing changed.
CREATE OR REPLACE FUNCTION school_app_guard() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF current_user <> 'gront_lys_app' THEN
    RETURN NEW;
  END IF;
  IF app_actor_is_faglig_leder() THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'school_app_guard: only the faglig leder changes the school'
    USING ERRCODE = 'insufficient_privilege', TABLE = 'school';
END
$$;
--> statement-breakpoint
CREATE TRIGGER school_app_guard BEFORE UPDATE ON "school"
  FOR EACH ROW EXECUTE FUNCTION school_app_guard();
