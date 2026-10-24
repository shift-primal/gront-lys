-- Spec 0035, AC-8: `corrector` ("Retter i TSK"), who fixes a TEA deviation in TSK while the case is at
-- `correcting`. No table or column changes; who registered the fix lives in the section's JSON.
ALTER TABLE "case_person" DROP CONSTRAINT "case_person_role_valid";--> statement-breakpoint
ALTER TABLE "case_person" ADD CONSTRAINT "case_person_role_valid" CHECK (role in ('reporter', 'affected', 'participant', 'observer', 'observed', 'controller', 'corrector'));