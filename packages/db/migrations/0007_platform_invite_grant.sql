-- invite and revoke write invited_by_member_id (always null on the platform, which the policies
-- enforce), and Postgres checks the column grant whatever the value.
GRANT UPDATE (invited_by_member_id) ON "member" TO gront_lys_platform;
