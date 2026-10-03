CREATE TABLE "account_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"reason" text,
	"session_id" uuid,
	"ip_address" text,
	"user_agent" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_event_kind_valid" CHECK (kind in ('sign_in', 'sign_in_failed', 'sign_out', 'session_revoked', 'reset_requested', 'reset_done', 'password_set')),
	CONSTRAINT "account_event_reason_valid" CHECK ((kind = 'sign_in_failed') = (reason is not null) and (reason is null or reason in ('wrong_password', 'throttled')))
);
--> statement-breakpoint
ALTER TABLE "account_event" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "auth_credential" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"password" text,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"scope" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "auth_credential_provider_account_unique" UNIQUE("provider_id","account_id")
);
--> statement-breakpoint
CREATE TABLE "rate_limit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"count" integer NOT NULL,
	"last_request" bigint NOT NULL,
	CONSTRAINT "rate_limit_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "account_event" ADD CONSTRAINT "account_event_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth_credential" ADD CONSTRAINT "auth_credential_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_event_user_at_idx" ON "account_event" USING btree ("user_id","at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "account_event_at_idx" ON "account_event" USING btree ("at");--> statement-breakpoint
CREATE INDEX "auth_credential_user_id_idx" ON "auth_credential" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "session_user_id_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");--> statement-breakpoint
CREATE POLICY "account_event_app_select" ON "account_event" AS PERMISSIVE FOR SELECT TO "gront_lys_app" USING (user_id = app_user_id());--> statement-breakpoint
CREATE POLICY "account_event_app_insert" ON "account_event" AS PERMISSIVE FOR INSERT TO "gront_lys_app" WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "account_event_platform_select" ON "account_event" AS PERMISSIVE FOR SELECT TO "gront_lys_platform" USING (true);--> statement-breakpoint
CREATE POLICY "account_event_platform_update" ON "account_event" AS PERMISSIVE FOR UPDATE TO "gront_lys_platform" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "account_event_platform_delete" ON "account_event" AS PERMISSIVE FOR DELETE TO "gront_lys_platform" USING (true);--> statement-breakpoint
-- Hand written below (spec 0006). FORCE is defence in depth, as on every RLS table.
ALTER TABLE "account_event" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Better Auth runs on the pooled app connection. These four are global, with no RLS, like "user".
GRANT SELECT, INSERT, UPDATE, DELETE ON "session", "auth_credential", "verification", "rate_limit" TO gront_lys_app;
--> statement-breakpoint
-- Append only for the app: it reads its own rows and inserts, never updates or deletes.
GRANT SELECT, INSERT ON "account_event" TO gront_lys_app;
--> statement-breakpoint
-- auth_cleanup clears IP and browser after 90 days and deletes rows after 5 years (AC-12).
GRANT SELECT, DELETE ON "account_event" TO gront_lys_platform;
--> statement-breakpoint
GRANT UPDATE (ip_address, user_agent) ON "account_event" TO gront_lys_platform;
