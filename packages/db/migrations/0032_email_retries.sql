ALTER TABLE "email_delivery" DROP CONSTRAINT "email_delivery_fail_reason_valid";--> statement-breakpoint
ALTER TABLE "email_delivery" ADD CONSTRAINT "email_delivery_fail_reason_valid" CHECK (fail_reason is null or fail_reason in ('provider_rejected', 'attempts_exhausted', 'transport_disabled', 'invite_superseded', 'link_refused'));--> statement-breakpoint
-- Same signature, now 8 attempts: Graphile's backoff spreads them over about half an hour, so a
-- short Mailjet outage no longer fails a mail for good, while a reset link (1 hour) still works
-- when it lands.
CREATE OR REPLACE FUNCTION app_queue_send_email(payload json) RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = pg_catalog, pg_temp
  AS $$
BEGIN
  PERFORM graphile_worker.add_job('send_email', payload, max_attempts => 8);
END
$$;
