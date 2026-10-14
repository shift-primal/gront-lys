-- Runs once, on an empty volume (docker compose) or as the first CI step (spec 0012, AC-2, AC-19).
-- gront_lys_owner stands in for Neon's owner: it logs in, creates roles and bypasses row level
-- security, but is not a superuser, so a migration that would fail on Neon fails here too.
-- The password is for this machine only and matches DATABASE_URL_UNPOOLED in .env.development.
create role gront_lys_owner login createrole bypassrls password 'owner-dev';
create database gront_lys owner gront_lys_owner;
create database gront_lys_test owner gront_lys_owner;
