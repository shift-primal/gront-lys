-- FORCE is defence in depth: app and platform never own tables and the owner bypasses RLS.
ALTER TABLE "school" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "member" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER school_touch BEFORE UPDATE ON "school"
  FOR EACH ROW EXECUTE FUNCTION app_touch_row();
--> statement-breakpoint
CREATE TRIGGER member_touch BEFORE UPDATE ON "member"
  FOR EACH ROW EXECUTE FUNCTION app_touch_row();
--> statement-breakpoint
-- Grants are explicit (no default privileges), so a forgotten one fails the catalog test.
GRANT SELECT ON "school" TO gront_lys_app;
--> statement-breakpoint
GRANT UPDATE (
  display_name, legal_name, org_number, approval_reference,
  visit_street, visit_postcode, visit_city,
  postal_street, postal_postcode, postal_city,
  contact_name, contact_phone, contact_email
) ON "school" TO gront_lys_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "member" TO gront_lys_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "user" TO gront_lys_app;
--> statement-breakpoint
GRANT SELECT ON "licence_class" TO gront_lys_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON "school" TO gront_lys_platform;
--> statement-breakpoint
GRANT UPDATE (display_name, status, closed_at) ON "school" TO gront_lys_platform;
--> statement-breakpoint
-- Never the name columns. The non name columns are needed for RETURNING id and for
-- UPDATE ... WHERE id = ..., which Postgres checks against SELECT grants.
GRANT SELECT (id, school_id, user_id, role, status, anonymised_at, created_at)
  ON "member" TO gront_lys_platform;
--> statement-breakpoint
GRANT INSERT ON "member" TO gront_lys_platform;
--> statement-breakpoint
GRANT UPDATE (status, user_id) ON "member" TO gront_lys_platform;
--> statement-breakpoint
GRANT SELECT ON "platform_member" TO gront_lys_platform;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "user" TO gront_lys_platform;
--> statement-breakpoint
GRANT SELECT ON "system_admin", "licence_class" TO gront_lys_platform;
--> statement-breakpoint
-- førerkortforskriften's classes, as Statens vegvesen uses them in TEA.
INSERT INTO "licence_class" (code, label, sort_order, deputy_area) VALUES
  ('AM146', 'Klasse AM146', 1, 'am146'),
  ('AM147', 'Klasse AM147', 2, null),
  ('A1', 'Klasse A1', 3, 'mc'),
  ('A2', 'Klasse A2', 4, 'mc'),
  ('A', 'Klasse A', 5, 'mc'),
  ('B', 'Klasse B', 6, null),
  ('B78', 'Klasse B med kode 78 (automat)', 7, null),
  ('B96', 'Klasse B med kode 96', 8, null),
  ('BE', 'Klasse BE', 9, null),
  ('C1', 'Klasse C1', 10, null),
  ('C1E', 'Klasse C1E', 11, null),
  ('C', 'Klasse C', 12, null),
  ('CE', 'Klasse CE', 13, null),
  ('D1', 'Klasse D1', 14, null),
  ('D1E', 'Klasse D1E', 15, null),
  ('D', 'Klasse D', 16, null),
  ('DE', 'Klasse DE', 17, null),
  ('S', 'Klasse S', 18, null),
  ('T', 'Klasse T', 19, 'tractor');
