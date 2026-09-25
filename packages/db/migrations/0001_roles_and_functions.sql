-- Roles are created NOLOGIN; passwords are set per Neon project by docs/runbooks/database-roles.md.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'gront_lys_app') THEN
    CREATE ROLE gront_lys_app NOLOGIN NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'gront_lys_platform') THEN
    CREATE ROLE gront_lys_platform NOLOGIN NOBYPASSRLS;
  END IF;
END
$$;
--> statement-breakpoint
-- A pooled connection that ran an earlier transaction reports '' rather than null, hence nullif.
CREATE OR REPLACE FUNCTION app_user_id() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ select nullif(current_setting('app.user_id', true), '')::uuid $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_school_id() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ select nullif(current_setting('app.school_id', true), '')::uuid $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_touch_row() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  new.updated_at = now();
  new.version = old.version + 1;
  RETURN new;
END
$$;
--> statement-breakpoint
-- Database backstop for isValidOrgNumber in @gront-lys/core: 9 digits, mod 11 check digit.
CREATE OR REPLACE FUNCTION is_valid_org_number(n text) RETURNS boolean
  LANGUAGE sql IMMUTABLE
  AS $$
    select case
      when n is null or n !~ '^\d{9}$' then false
      else (
        select case when r = 11 then 0 else r end = substr(n, 9, 1)::int
        from (
          select 11 - (sum(substr(n, i::int, 1)::int * w) % 11) as r
          from unnest(array[3, 2, 7, 6, 5, 4, 3, 2]) with ordinality as t(w, i)
        ) s
      )
    end
  $$;
