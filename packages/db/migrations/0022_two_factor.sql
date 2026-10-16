CREATE TABLE "email_change" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"new_email" text NOT NULL,
	"step" text NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_change_token_unique" UNIQUE("token_hash"),
	CONSTRAINT "email_change_step_valid" CHECK (step in ('approve_old', 'confirm_new'))
);
--> statement-breakpoint
CREATE TABLE "two_factor" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"secret" text NOT NULL,
	"backup_codes" text NOT NULL,
	"verified" boolean DEFAULT false NOT NULL,
	"failed_verification_count" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "two_factor_user_unique" UNIQUE("user_id")
);
--> statement-breakpoint
ALTER TABLE "account_event" DROP CONSTRAINT "account_event_kind_valid";--> statement-breakpoint
ALTER TABLE "account_event" DROP CONSTRAINT "account_event_reason_valid";--> statement-breakpoint
ALTER TABLE "member_event" DROP CONSTRAINT "member_event_kind_valid";--> statement-breakpoint
ALTER TABLE "platform_event" DROP CONSTRAINT "platform_event_kind_valid";--> statement-breakpoint
ALTER TABLE "session" ADD COLUMN "confirmed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "two_factor_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "email_change" ADD CONSTRAINT "email_change_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "two_factor" ADD CONSTRAINT "two_factor_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "email_change_expires_at_idx" ON "email_change" USING btree ("expires_at");--> statement-breakpoint
ALTER TABLE "account_event" ADD CONSTRAINT "account_event_kind_valid" CHECK (kind in ('sign_in', 'sign_in_failed', 'sign_out', 'session_revoked', 'reset_requested', 'reset_done', 'password_set', 'invite_accepted', 'two_factor_enabled', 'two_factor_disabled', 'two_factor_reset', 'backup_codes_generated', 'backup_code_used', 'step_up_confirmed', 'step_up_failed', 'password_changed', 'email_change_requested', 'email_changed', 'trusted_browsers_forgotten'));--> statement-breakpoint
ALTER TABLE "account_event" ADD CONSTRAINT "account_event_reason_valid" CHECK ((kind = 'sign_in_failed') = (reason is not null) and (reason is null or reason in ('wrong_password', 'throttled', 'wrong_code', 'code_locked')));--> statement-breakpoint
ALTER TABLE "member_event" ADD CONSTRAINT "member_event_kind_valid" CHECK (kind in ('member_invited', 'invite_resent', 'invite_withdrawn', 'invite_accepted', 'member_deactivated', 'member_reactivated', 'role_changed', 'password_reset_sent', 'contact_changed', 'contact_permission_changed', 'health_changed', 'health_removed', 'employment_changed', 'teaching_changed', 'competence_added', 'competence_changed', 'competence_removed', 'two_factor_reset'));--> statement-breakpoint
ALTER TABLE "platform_event" ADD CONSTRAINT "platform_event_kind_valid" CHECK (kind in ('admin_created', 'school_created', 'school_renamed', 'dpa_recorded', 'school_paused', 'school_resumed', 'school_closed', 'leader_invited', 'invite_resent', 'invite_withdrawn', 'two_factor_reset'));--> statement-breakpoint
-- Hand written below (spec 0014). Better Auth runs on the app connection; both tables are global
-- with no RLS, like "session" and "user".
GRANT SELECT, INSERT, UPDATE, DELETE ON "two_factor", "email_change" TO gront_lys_app;
--> statement-breakpoint
-- Whether an account is a system admin or the active faglig leder of any school (AC-11). A
-- function, because RLS hides the other schools' members from a leader.
CREATE OR REPLACE FUNCTION app_account_is_protected(target uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    select exists (select 1 from public.system_admin where user_id = target)
      or exists (
        select 1 from public.member
        where user_id = target and role = 'faglig_leder' and status = 'active'
      )
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_account_is_protected(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_account_is_protected(uuid) TO gront_lys_app;
--> statement-breakpoint
-- The signed in account's own facts for the two factor rule (AC-4): whether it is a system admin
-- and how many schools it leads as an active faglig leder. It reads only `app_user_id()`, so no
-- caller can ask about another account.
CREATE OR REPLACE FUNCTION app_my_account_security(OUT is_system_admin boolean, OUT leader_school_count integer)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    select
      exists (select 1 from public.system_admin where user_id = public.app_user_id()),
      (select count(*)::integer from public.member
        where user_id = public.app_user_id() and role = 'faglig_leder' and status = 'active')
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_my_account_security() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_my_account_security() TO gront_lys_app;
--> statement-breakpoint
-- Support's leader reset (AC-12) on the platform role: account tables only, never school data.
-- It turns two factor off, removes the password and ends sessions and remembered browsers.
GRANT SELECT (id, user_id), DELETE ON "two_factor" TO gront_lys_platform;
--> statement-breakpoint
GRANT SELECT (id, two_factor_enabled), UPDATE (two_factor_enabled) ON "user" TO gront_lys_platform;
--> statement-breakpoint
GRANT SELECT (id, user_id, provider_id), UPDATE (password) ON "auth_credential" TO gront_lys_platform;
--> statement-breakpoint
GRANT SELECT (id, user_id), DELETE ON "session" TO gront_lys_platform;
--> statement-breakpoint
GRANT SELECT (id, identifier, value), DELETE ON "verification" TO gront_lys_platform;
