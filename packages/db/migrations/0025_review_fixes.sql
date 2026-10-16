-- Hand written (spec 0014, from /check review). Support's leader reset (AC-12) also ends a
-- pending email change, so the platform role may find and delete that one row.
GRANT SELECT (user_id), DELETE ON "email_change" TO gront_lys_platform;
--> statement-breakpoint
-- The platform role's UPDATE on "auth_credential"."password" exists only to remove a password.
-- A trigger keeps it to that: the platform role may set it to null and nothing else.
CREATE OR REPLACE FUNCTION auth_credential_platform_guard() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = public, pg_temp
  AS $$
    begin
      if current_user = 'gront_lys_platform' and new.password is not null then
        raise exception 'the platform role may only remove a password'
          using errcode = '42501';
      end if;
      return new;
    end
  $$;
--> statement-breakpoint
CREATE TRIGGER auth_credential_platform_guard
  BEFORE UPDATE OF password ON "auth_credential"
  FOR EACH ROW EXECUTE FUNCTION auth_credential_platform_guard();
