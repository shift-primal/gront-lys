ALTER TABLE "email_delivery" DROP CONSTRAINT "email_delivery_template_valid";--> statement-breakpoint
ALTER TABLE "email_delivery" ADD CONSTRAINT "email_delivery_template_valid" CHECK (template in ('password_reset', 'leader_invite', 'member_invite', 'two_factor_reset'));--> statement-breakpoint
CREATE POLICY "account_event_platform_insert" ON "account_event" AS PERMISSIVE FOR INSERT TO "gront_lys_platform" WITH CHECK (true);--> statement-breakpoint
-- Hand written below (spec 0014). The platform role records support's two factor reset on the
-- leader's account (AC-12), and reads a session's last confirmation for step up (AC-7).
GRANT INSERT ON "account_event" TO gront_lys_platform;
--> statement-breakpoint
GRANT SELECT (confirmed_at) ON "session" TO gront_lys_platform;
