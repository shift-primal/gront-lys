CREATE TABLE "member_invite" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"school_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"member_id" uuid NOT NULL,
	"email" text NOT NULL,
	"token_hash" text,
	"expires_at" timestamp with time zone,
	"created_by_user_id" uuid NOT NULL,
	CONSTRAINT "member_invite_school_scope_key" UNIQUE("school_id","id"),
	CONSTRAINT "member_invite_live" CHECK ((token_hash is null) = (expires_at is null)),
	CONSTRAINT "member_invite_email_lower" CHECK (email = lower(email)),
	CONSTRAINT "member_invite_token_hash_format" CHECK (token_hash ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "member_invite" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "platform_event" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"school_id" uuid,
	"member_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_event_kind_valid" CHECK (kind in ('admin_created', 'school_created', 'school_renamed', 'dpa_recorded', 'school_paused', 'school_resumed', 'school_closed', 'leader_invited', 'invite_resent', 'invite_withdrawn'))
);
--> statement-breakpoint
ALTER TABLE "platform_event" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "account_event" DROP CONSTRAINT "account_event_kind_valid";--> statement-breakpoint
ALTER TABLE "school" ADD COLUMN "dpa_signed_on" date;--> statement-breakpoint
ALTER TABLE "school" ADD COLUMN "dpa_version" text;--> statement-breakpoint
ALTER TABLE "school" ADD COLUMN "dpa_signed_by" text;--> statement-breakpoint
ALTER TABLE "member_invite" ADD CONSTRAINT "member_invite_school_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_invite" ADD CONSTRAINT "member_invite_member_fk" FOREIGN KEY ("school_id","member_id") REFERENCES "public"."member"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "member_invite_one_per_member" ON "member_invite" USING btree ("member_id");--> statement-breakpoint
CREATE UNIQUE INDEX "member_invite_token_hash_unique" ON "member_invite" USING btree ("token_hash") WHERE token_hash is not null;--> statement-breakpoint
CREATE INDEX "platform_event_created_at_idx" ON "platform_event" USING btree ("created_at");--> statement-breakpoint
ALTER TABLE "account_event" ADD CONSTRAINT "account_event_kind_valid" CHECK (kind in ('sign_in', 'sign_in_failed', 'sign_out', 'session_revoked', 'reset_requested', 'reset_done', 'password_set', 'invite_accepted'));--> statement-breakpoint
ALTER TABLE "school" ADD CONSTRAINT "school_dpa_complete" CHECK ((dpa_signed_on is null) = (dpa_version is null) and (dpa_signed_on is null) = (dpa_signed_by is null));--> statement-breakpoint
ALTER TABLE "school" ADD CONSTRAINT "school_dpa_lengths" CHECK (length(dpa_version) between 1 and 40 and length(dpa_signed_by) between 1 and 120);--> statement-breakpoint
CREATE POLICY "member_invite_app_all" ON "member_invite" AS PERMISSIVE FOR ALL TO "gront_lys_app" USING (school_id = app_school_id()) WITH CHECK (school_id = app_school_id());--> statement-breakpoint
CREATE POLICY "member_invite_app_open_insert" ON "member_invite" AS RESTRICTIVE FOR INSERT TO "gront_lys_app" WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "member_invite_app_open_update" ON "member_invite" AS RESTRICTIVE FOR UPDATE TO "gront_lys_app" USING (not app_school_is_closed()) WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "member_invite_app_open_delete" ON "member_invite" AS RESTRICTIVE FOR DELETE TO "gront_lys_app" USING (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "member_invite_platform_select" ON "member_invite" AS PERMISSIVE FOR SELECT TO "gront_lys_platform" USING (true);--> statement-breakpoint
CREATE POLICY "member_invite_platform_insert" ON "member_invite" AS PERMISSIVE FOR INSERT TO "gront_lys_platform" WITH CHECK (exists (select 1 from member m where m.school_id = member_invite.school_id and m.id = member_invite.member_id and m.role = 'faglig_leder' and m.status in ('invited', 'no_login')) and not school_has_active_faglig_leder(school_id) and not exists (select 1 from school s where s.id = member_invite.school_id and s.status = 'closed'));--> statement-breakpoint
CREATE POLICY "member_invite_platform_update" ON "member_invite" AS PERMISSIVE FOR UPDATE TO "gront_lys_platform" USING (exists (select 1 from member m where m.school_id = member_invite.school_id and m.id = member_invite.member_id and m.role = 'faglig_leder' and m.status in ('invited', 'no_login')) and not school_has_active_faglig_leder(school_id) and not exists (select 1 from school s where s.id = member_invite.school_id and s.status = 'closed')) WITH CHECK (exists (select 1 from member m where m.school_id = member_invite.school_id and m.id = member_invite.member_id and m.role = 'faglig_leder' and m.status in ('invited', 'no_login')) and not school_has_active_faglig_leder(school_id) and not exists (select 1 from school s where s.id = member_invite.school_id and s.status = 'closed'));--> statement-breakpoint
CREATE POLICY "platform_event_platform_select" ON "platform_event" AS PERMISSIVE FOR SELECT TO "gront_lys_platform" USING (true);--> statement-breakpoint
CREATE POLICY "platform_event_platform_insert" ON "platform_event" AS PERMISSIVE FOR INSERT TO "gront_lys_platform" WITH CHECK (true);--> statement-breakpoint
ALTER POLICY "member_platform_insert" ON "member" TO gront_lys_platform WITH CHECK (role = 'faglig_leder' and status in ('no_login', 'invited') and not school_has_active_faglig_leder(school_id) and not exists (select 1 from school s where s.id = member.school_id and s.status = 'closed') and exists (select 1 from school s where s.id = member.school_id and s.dpa_signed_on is not null) and invited_by_member_id is null);--> statement-breakpoint
ALTER POLICY "member_platform_update" ON "member" TO gront_lys_platform USING (role = 'faglig_leder' and status in ('no_login', 'invited') and not school_has_active_faglig_leder(school_id) and not exists (select 1 from school s where s.id = member.school_id and s.status = 'closed') and exists (select 1 from school s where s.id = member.school_id and s.dpa_signed_on is not null)) WITH CHECK (role = 'faglig_leder' and status in ('no_login', 'invited') and not school_has_active_faglig_leder(school_id) and not exists (select 1 from school s where s.id = member.school_id and s.status = 'closed') and exists (select 1 from school s where s.id = member.school_id and s.dpa_signed_on is not null) and invited_by_member_id is null);--> statement-breakpoint
-- Hand written below (spec 0008). FORCE is defence in depth, as on every RLS table.
ALTER TABLE "member_invite" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "platform_event" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER member_invite_touch BEFORE UPDATE ON "member_invite"
  FOR EACH ROW EXECUTE FUNCTION app_touch_row();
--> statement-breakpoint
-- The app role reads and deletes (accept) a school's links; INSERT and UPDATE come with #11.
GRANT SELECT, DELETE ON "member_invite" TO gront_lys_app;
--> statement-breakpoint
-- The platform makes, replaces and withdraws a leader's link. Never DELETE.
GRANT SELECT, INSERT ON "member_invite" TO gront_lys_platform;
--> statement-breakpoint
GRANT UPDATE (token_hash, expires_at, email, created_by_user_id) ON "member_invite" TO gront_lys_platform;
--> statement-breakpoint
-- Append only: the platform reads and inserts, the app role holds nothing.
GRANT SELECT, INSERT ON "platform_event" TO gront_lys_platform;
--> statement-breakpoint
-- The admin area records and corrects the data processing agreement (AC-5, AC-6).
GRANT UPDATE (dpa_signed_on, dpa_version, dpa_signed_by) ON "school" TO gront_lys_platform;
--> statement-breakpoint
-- No role changes or deletes a row, the owner included; #13 sets retention and the one deletion path.
CREATE OR REPLACE FUNCTION platform_event_append_only() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  RAISE EXCEPTION 'platform_event_append_only: platform events are never changed or deleted'
    USING ERRCODE = 'check_violation', CONSTRAINT = 'platform_event_append_only', TABLE = 'platform_event';
END
$$;
--> statement-breakpoint
CREATE TRIGGER platform_event_append_only BEFORE UPDATE OR DELETE ON "platform_event"
  FOR EACH ROW EXECUTE FUNCTION platform_event_append_only();
--> statement-breakpoint
-- The invite page finds its school and account before any context exists (it runs as the owner).
-- At most one row, for an exact non null hash, so nothing can list invites. A hint only: the
-- accept checks everything again under the school lock.
CREATE OR REPLACE FUNCTION member_invite_lookup(p_token_hash text)
  RETURNS TABLE (school_id uuid, member_id uuid, user_id uuid, expires_at timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    select i.school_id, i.member_id, m.user_id, i.expires_at
    from public.member_invite i
    join public.member m on m.school_id = i.school_id and m.id = i.member_id
    where p_token_hash is not null and i.token_hash = p_token_hash
    limit 1
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION member_invite_lookup(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION member_invite_lookup(text) TO gront_lys_app;
