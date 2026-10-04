CREATE TABLE "email_delivery" (
	"id" uuid PRIMARY KEY NOT NULL,
	"template" text NOT NULL,
	"school_id" uuid,
	"user_id" uuid,
	"status" text DEFAULT 'queued' NOT NULL,
	"queued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"provider_message_id" text,
	"bounce_hard" boolean,
	"problem" text,
	"fail_reason" text,
	CONSTRAINT "email_delivery_template_valid" CHECK (template in ('password_reset', 'leader_invite')),
	CONSTRAINT "email_delivery_status_valid" CHECK (status in ('queued', 'sent', 'delivered', 'bounced', 'complained', 'failed')),
	CONSTRAINT "email_delivery_fail_reason_valid" CHECK (fail_reason is null or fail_reason in ('provider_rejected', 'attempts_exhausted', 'transport_disabled', 'invite_superseded')),
	CONSTRAINT "email_delivery_failed_has_reason" CHECK ((status = 'failed') = (fail_reason is not null)),
	CONSTRAINT "email_delivery_bounce_hard_on_bounce" CHECK (bounce_hard is null or status = 'bounced'),
	CONSTRAINT "email_delivery_sent_at_after_queue" CHECK (status = 'queued' or sent_at is not null or status = 'failed')
);
--> statement-breakpoint
ALTER TABLE "email_delivery" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "member_invite" ADD COLUMN "delivery_id" uuid;--> statement-breakpoint
ALTER TABLE "email_delivery" ADD CONSTRAINT "email_delivery_school_id_school_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_delivery" ADD CONSTRAINT "email_delivery_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "email_delivery_provider_message_id_unique" ON "email_delivery" USING btree ("provider_message_id");--> statement-breakpoint
CREATE INDEX "email_delivery_queued_at_idx" ON "email_delivery" USING btree ("queued_at");--> statement-breakpoint
CREATE INDEX "email_delivery_user_id_idx" ON "email_delivery" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "email_delivery_school_id_idx" ON "email_delivery" USING btree ("school_id");--> statement-breakpoint
CREATE UNIQUE INDEX "member_invite_delivery_id_unique" ON "member_invite" USING btree ("delivery_id") WHERE delivery_id is not null;--> statement-breakpoint
CREATE POLICY "email_delivery_app_insert" ON "email_delivery" AS PERMISSIVE FOR INSERT TO "gront_lys_app" WITH CHECK (status = 'queued' and sent_at is null and delivered_at is null and provider_message_id is null and bounce_hard is null and problem is null and fail_reason is null);--> statement-breakpoint
CREATE POLICY "email_delivery_platform_insert" ON "email_delivery" AS PERMISSIVE FOR INSERT TO "gront_lys_platform" WITH CHECK (status = 'queued' and sent_at is null and delivered_at is null and provider_message_id is null and bounce_hard is null and problem is null and fail_reason is null);--> statement-breakpoint
CREATE POLICY "email_delivery_platform_select" ON "email_delivery" AS PERMISSIVE FOR SELECT TO "gront_lys_platform" USING (true);--> statement-breakpoint
CREATE POLICY "email_delivery_platform_update" ON "email_delivery" AS PERMISSIVE FOR UPDATE TO "gront_lys_platform" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "email_delivery_platform_delete" ON "email_delivery" AS PERMISSIVE FOR DELETE TO "gront_lys_platform" USING (true);--> statement-breakpoint
-- Hand written below (spec 0009). FORCE is defence in depth, as on every RLS table.
ALTER TABLE "email_delivery" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- The app role only queues: a first state row, then the job. No SELECT, so no RETURNING and
-- no ON CONFLICT (AC-9).
GRANT INSERT ON "email_delivery" TO gront_lys_app;
--> statement-breakpoint
-- The admin area queues an invite; the worker and the events route move rows; auth_cleanup
-- deletes them after 90 days.
GRANT SELECT, INSERT, UPDATE, DELETE ON "email_delivery" TO gront_lys_platform;
--> statement-breakpoint
-- Same signature, now 5 attempts (AC-5), and the platform role may queue too (AC-12).
CREATE OR REPLACE FUNCTION app_queue_send_email(payload json) RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = pg_catalog, pg_temp
  AS $$
BEGIN
  PERFORM graphile_worker.add_job('send_email', payload, max_attempts => 5);
END
$$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_queue_send_email(json) TO gront_lys_platform;
--> statement-breakpoint
-- The admin area names the delivery that may replace an invite's token, and clears it on a
-- copied link or a withdraw.
GRANT UPDATE (delivery_id) ON "member_invite" TO gront_lys_platform;
--> statement-breakpoint
-- The worker sets an emailed invite's token hash right before sending (AC-13): only on the
-- invite that still waits for this exact delivery, has a live token, whose member is still
-- `invited`, in a school that is not closed. Answers whether it did. Built like
-- member_invite_lookup: the owner bypasses RLS, so it reaches the forced RLS table.
CREATE OR REPLACE FUNCTION member_invite_issue_for_email(
  p_delivery_id uuid,
  p_token_hash text,
  p_expires_at timestamptz
) RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
DECLARE
  changed integer;
BEGIN
  UPDATE public.member_invite i
     SET token_hash = p_token_hash, expires_at = p_expires_at
   WHERE p_delivery_id IS NOT NULL
     AND i.delivery_id = p_delivery_id
     AND i.token_hash IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM public.member m
        WHERE m.school_id = i.school_id AND m.id = i.member_id AND m.status = 'invited'
     )
     AND NOT EXISTS (
       SELECT 1 FROM public.school s WHERE s.id = i.school_id AND s.status = 'closed'
     );
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed > 0;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION member_invite_issue_for_email(uuid, text, timestamptz) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION member_invite_issue_for_email(uuid, text, timestamptz) TO gront_lys_platform;
