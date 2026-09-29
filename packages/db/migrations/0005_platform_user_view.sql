CREATE VIEW "public"."platform_user" AS (select "id", "email", "email_verified", "created_at" from "user");--> statement-breakpoint
-- The platform role reads accounts only through platform_user: emails, never name or image.
-- SELECT (id) is what INSERT ... RETURNING id needs; the other columns take their defaults.
REVOKE ALL ON "user" FROM gront_lys_platform;
--> statement-breakpoint
GRANT SELECT (id) ON "user" TO gront_lys_platform;
--> statement-breakpoint
GRANT INSERT (name, email) ON "user" TO gront_lys_platform;
--> statement-breakpoint
GRANT SELECT ON "platform_user" TO gront_lys_platform;
