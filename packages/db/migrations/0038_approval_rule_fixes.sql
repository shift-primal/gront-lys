-- Spec 0023 amended (#176, AC-17). The health certificate delivery date goes, with its table, its
-- policies, triggers and grants (Kasper's decision on #120: probably art. 9 data with a weak
-- basis). Old `health_changed` and `health_removed` events stay in the log.
DROP TABLE "teacher_health" CASCADE;--> statement-breakpoint
-- The period start is stored (AC-1, AC-2), backfilled from the end the way the form prefills it:
-- a first § 36 period (ending by 2030) from 1 January of the year before, a later one five years
-- back from its end.
ALTER TABLE "teacher_approval_period" ADD COLUMN "period_starts_on" date;--> statement-breakpoint
UPDATE "teacher_approval_period" SET "period_starts_on" = CASE
  WHEN period_ends_on <= date '2030-12-31'
    THEN make_date(extract(year from period_ends_on)::int - 1, 1, 1)
  ELSE (period_ends_on - interval '5 years' + interval '1 day')::date
END;--> statement-breakpoint
ALTER TABLE "teacher_approval_period" ALTER COLUMN "period_starts_on" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "teacher_approval_period" ADD CONSTRAINT "teacher_approval_period_starts_on_range" CHECK (period_starts_on between '1950-01-01' and '2100-12-31');--> statement-breakpoint
ALTER TABLE "teacher_approval_period" ADD CONSTRAINT "teacher_approval_period_starts_before_end" CHECK (period_starts_on < period_ends_on);--> statement-breakpoint
-- A class's special education day (AC-19, AC-21).
ALTER TABLE "class_authorisation" ADD COLUMN "special_education_on" date;--> statement-breakpoint
ALTER TABLE "class_authorisation" ADD CONSTRAINT "class_authorisation_special_education_range" CHECK (special_education_on between '1950-01-01' and '2100-12-31');--> statement-breakpoint
-- The leader sets and clears it (the UPDATE policy is the leader's); no other column opens up.
GRANT UPDATE (special_education_on) ON "class_authorisation" TO gront_lys_app;--> statement-breakpoint
ALTER TABLE "member_event" DROP CONSTRAINT "member_event_kind_valid";--> statement-breakpoint
ALTER TABLE "member_event" ADD CONSTRAINT "member_event_kind_valid" CHECK (kind in ('member_invited', 'invite_resent', 'invite_withdrawn', 'invite_accepted', 'member_deactivated', 'member_reactivated', 'role_changed', 'password_reset_sent', 'contact_changed', 'contact_permission_changed', 'health_changed', 'health_removed', 'employment_changed', 'teaching_changed', 'competence_added', 'competence_changed', 'competence_removed', 'two_factor_reset', 'authorisation_added', 'authorisation_confirmed', 'authorisation_ended', 'authorisation_removed', 'deputy_area_assigned', 'deputy_area_ended', 'approval_period_changed', 'approval_period_removed', 'continuing_education_added', 'continuing_education_removed', 'special_education_changed'));
