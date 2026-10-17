# packages/core (`@gront-lys/core`)

## Overview

The functional core: business rules as pure functions over immutable data. The db package, web, and worker import it; it imports nothing from them.

## Key files

| File | Owns |
|---|---|
| `src/result.ts` | `Result<T, E>` with `ok` and `err`, exported as `@gront-lys/core/result` |
| `src/tenancy/index.ts` | Tenancy entry, exported as `@gront-lys/core/tenancy` |
| `src/tenancy/values.ts` | Role, member status, school status and deputy area lists plus their Zod schemas, and `teachingRoles` (the roles a deviation may concern; generates no CHECK) |
| `src/tenancy/access.ts` | `schoolAccess`: whether a member may enter a school, in full or read only (a closed school, for its faglig leder only) |
| `src/tenancy/member.ts` | `memberTransition`: the member lifecycle (invite, accept, revoke, deactivate, reactivate, anonymise), and `handover` of the faglig leder role |
| `src/tenancy/retention.ts` | `retainedUntil`, `isPastRetention`: 31 December of the fifth year after leaving or closing, counted in Europe/Oslo |
| `src/tenancy/landing.ts` | `landingTarget`: which school, the picker, the admin area (a system admin with no school), or no school after sign in |
| `src/tenancy/school-status.ts` | `schoolStatusChange` (pause and resume) and `canCloseSchool` (the slug typed in full); a closed school changes no more |
| `src/tenancy/invite.ts` | `inviteState`, `inviteExpiresAt` (7 days), `leaderState` (a school's leader as invited, active or missing), `canInviteLeader` |
| `src/tenancy/people.ts` | The people page rules ([spec 0010](../../docs/specs/0010-teacher-office-accounts/index.md)): `canInviteMember`, `memberActions` (what a row offers; nothing on your own row, a `faglig_leder` row, or in a closed school), `personState` (the status column), and `inviteMemberForm` |
| `src/tenancy/school-info.ts` | The school page rules ([spec 0011](../../docs/specs/0011-school-information/index.md)): the section schemas, `normalisePhone`, `reportableChanges` (the `school_event` kinds), `canAddClass`, `canRemoveClass`, `canSetTeaDate` |
| `src/people/index.ts`, `src/people/teacher.ts` | Teacher card rules, exported as `@gront-lys/core/people` ([spec 0013](../../docs/specs/0013-teacher-list-card/index.md)): the section schemas and forms, `healthWarning` (expired, or within 6 calendar months), `firstAidMissing`, `sortCompetences`, `editableSections` (who edits what), `employmentChange` (leaving needs an end date, never the leader's own card), `profileChanges` (the `member_event` kinds). `src/people/authorisation.ts` and `src/people/deputy.ts` ([spec 0015](../../docs/specs/0015-class-authorisations-deputy-areas/index.md)): `authorisationState`, the add, check, end and remove forms, `classesCell` (the list's "Klasser" column), the deputy area forms, `deputyEligibility`, `leaderCoversArea` and `roleAfterAreas` (the role follows the areas held) |
| `src/readiness/index.ts`, `src/readiness/readiness.ts` | The readiness board, exported as `@gront-lys/core/readiness` ([spec 0022](../../docs/specs/0022-compliance-readiness-board/index.md)): `readiness(facts, today)` is the only place a gap is decided (class cover, class and person gaps, each with its tone, rule code and fix); `coveringClasses` (B78 through B, B96 through B96 or BE); `readinessCounts` counts rows by their worst tone, for the tab and Innboks. Ids and codes only, no words |
| `src/tenancy/dpa.ts`, `src/tenancy/slug.ts` | `dpaComplete` (the agreement a school needs before an invite), `suggestSlug` (an address from a school's name) |
| `src/platform/index.ts` | Admin area entry, exported as `@gront-lys/core/platform` ([spec 0008](../../docs/specs/0008-school-provisioning/index.md)): `platformActions`, `platformEventKinds`, and the admin form schemas (`createSchoolForm`, `dpaFields`, `inviteLeaderForm`, `renameSchoolForm`) |
| `src/tenancy/validate.ts` | Slug and organisasjonsnummer (mod 11) checks and schemas |
| `src/cases/index.ts` | Cases entry, exported as `@gront-lys/core/cases` ([spec 0003](../../docs/specs/0003-case-model/index.md)) |
| `src/cases/case.ts` | The case actions (`createCase`, `changeStep`, `changeFields`, `cancel`, `reopen`, `saveSection`, `addEntry`, `addNote`, people, `redact`), each returning the new state plus the events to append; `moveNeeds` (the missing `sectionRequired` section and whether `reasonRequired` applies to a move, which `changeStep` enforces with `section_required` and `reason_required` and the case page shows) |
| `src/cases/define.ts` | `defineCaseType`: a type's steps, fields, `categories` (with `fields.category`, `absent` exactly when there are none), person roles, sections, and who creates, reads and writes each part (`creators`, `defaultAudience`, section `readers` and `writers`, `shareTo`, `notesReaders`, `peopleReaders`), plus `reasonRequired` (moves that need a reason), `sectionRequired` (moves that need a saved `document` section first, such as a deviation's conclusion before it closes from handling; a redacted snapshot still counts), `defaultOwner` (`faglig_leder` or `creator`, who owns a new case unless the form names another; `defaultOwnerOf` in `case.ts` applies it), the optional `stepMovers` (per step, the audiences who may move out of it, replacing leader-or-owner for `changeStep` there; spec 0019) and `inboxLeadersSeeNew` (false keeps a new case owned by someone else out of leaders' inboxes) |
| `src/cases/registry.ts` | The registered types, `validateCaseType` (which also refuses a `sectionRequired` rule that names no move or no `document` section, and a `stepMovers` entry naming an unknown step or audience, or nobody), `caseReference` and `parseReference` (`AVV-12` back to type and number), and the type, step and category (`caseTypeCategories`) lists the CHECKs are generated from |
| `src/cases/types/` | One file per case type (`follow-up.ts`, the `TIL` follow up of [spec 0019](../../docs/specs/0019-follow-ups/index.md) with `followUpCategories`, its owner the creator by default and `for_control` moved only by a leader or the controller, its sections `description`, `subtasks` (at most 30, each with a form made uuid; `followUpSubtasksInputSchema` is what a save sends, `done` and never a date) and `progress`, read by leader, owner, affected and controller, and `subtaskOverdue`; and `deviation.ts`, with its value lists such as `deviationCategories`, `deviationFoundBy`, `deviationPartyRoles`, `deviationFindings` and `deviationOutcomes`, its section schemas, and `suggestsHigherSeverity`, the hint "Vurdering" shows) |
| `src/cases/values.ts` | Stages, severities, event kinds, redactable kinds, person roles, section kinds, plus their Zod schemas |
| `src/cases/due.ts` | `daysLeft`, `isOverdue` |
| `src/cases/flows.ts` | Multi step changes as one: `deviationReport` (case, reporter and description together), `saveDeviationDocument` (a deviation's document section plus the description's own rules: no date after today in Europe/Oslo, a new suggested teacher must be active and teaching; every member "Parter" names must be in the school, read with `partyMemberIds`), `addAffectedPerson` (only an active teaching member), `affectedSuggestion` (whom "Foreslått berørt lærer" offers), `moveWithNote` (a step move, cancel or reopen plus its note), `followUpCreate` ("Nytt tiltak": `due_in_past` before today in Europe/Oslo; "Flere detaljer" adds each affected teacher, only an active teaching member, and the description, its found date not after today and never without a text, in the same change) and `saveFollowUpDocument` (a follow up's description, its found date not after today, or its whole subtask list: a newly done item takes today in Europe/Oslo from `ctx.now`, one already done keeps its date, and a save that leaves the list as saved is an empty change), all checks before any write ([spec 0007](../../docs/specs/0007-core-loop-inbox/index.md)) |
| `src/cases/list.ts` | The case list ([spec 0018](../../docs/specs/0018-general-deviations/index.md), AC-13, AC-14): `caseListFiltersFor` (the filters, every unknown value falling back to its default, `_none` for "Uten klasse" and "Ikke satt"), `caseListCursor` (a malformed one is page one), `caseListStages`, `showsReporter` ("Meldt av" on the row's full target, or to the reporter) and `caseListRow` (each row's columns, the age in Europe/Oslo calendar days, the due date and `overdue`); for follow ups (spec 0019, AC-12) `followUpListFilters`, `caseListInvolving` ("Gjelder": `meg` or `alle`), `defaultCaseListInvolving` (`alle` for leaders, `meg` for everyone else) and `caseListInvolvingRoles` (owner, affected or controller is "Gjelder meg") |
| `src/cases/forms.ts` | One Zod schema per case form (`reportDeviationForm`, `moveCaseForm`, `reasonForm`, `descriptionForm`, `caseFieldsFormFor`, `factEntryForm`, `statementEntryForm`, `partiesForm` (with `partiesContent`), `assessmentForm`, `conclusionForm`; `moveCaseFormFor` requires the reason when the move needs one; `reportDeviationFormFor` and `descriptionFormFor` add the browser's "not after today" check; `newFollowUpForm` and `newFollowUpFormFor`, "Nytt tiltak" with its "not before today" check and the optional "Flere detaljer" (a found date not after today, and only with a text); `followUpDescriptionForm` and `followUpDescriptionFormFor`, and `subtasksForm` for a follow up's sections; "Fremdrift" takes `factEntryForm`'s text), shared by the browser form and the server validator, and `caseFieldsDiff`: only the fields that changed from what loaded |
| `src/inbox/index.ts` | Inbox entry, exported as `@gront-lys/core/inbox` ([spec 0007](../../docs/specs/0007-core-loop-inbox/index.md)) |
| `src/inbox/items.ts` | `inboxItems`: picks (`picksCase`), groups (`forfalt`, `snart`, `venter`, `planlagt`), ranks and gives the reason for each open case; `caseBadge` for the status badge. Computed on every load, no table |
| `src/access/index.ts` | Permissions entry, exported as `@gront-lys/core/access` ([spec 0004](../../docs/specs/0004-permission-model/index.md)) |
| `src/access/can.ts` | `can`: the only permission decision (school actions, create, case actions), and `canChange` for what a change really does |
| `src/access/case.ts` | `CaseTarget` (with the case's `step`, which `stepMovers` reads), `isCaseLeader` (the faglig leder, or a deputy in their area on a case that is not restricted), `inAudience` |
| `src/access/school.ts` | `schoolActions`: the role matrix for everything outside cases |
| `src/access/view.ts` | `caseView`: the sections, notes, people and events a member reads, masked actors, `readsSections` (every section key read, saved or not), `sharedSections` (entries sections read only through shares), and `allowed`; `offeredActions`: `allowed` narrowed by the stage, plus the steps "Neste steg" offers |
| `src/auth/index.ts` | Auth entry, exported as `@gront-lys/core/auth` ([spec 0006](../../docs/specs/0006-sign-in-sessions/index.md)) |
| `src/auth/throttle.ts` | Throttle kinds, windows, limits and key prefixes, `throttleVerdict`, `retryMinutes`: fixed windows a refused attempt never moves |
| `src/auth/return-path.ts` | `safeReturnPath`: the only check a `til` return path passes |
| `src/auth/browser.ts` | `browserLabel`: browser and operating system from a user agent, for the session list |
| `src/auth/values.ts` | Account event kinds, sign in failure reasons, password length and session lifetimes, the step up window and remembered browser days |
| `src/auth/two-factor.ts` | `twoFactorRequired` (leaders and system admins), `stepUpFresh`, `canResetTwoFactor`: who may reset whose two factor ([spec 0014](../../docs/specs/0014-two-factor-step-up-account/index.md)) |
| `src/auth/email-change.ts` | `emailChangeForm`, `emailChangeStart` (which address gets the first link), `emailLinkStep`: the email change flow's rules |
| `src/email/index.ts` | Email entry, exported as `@gront-lys/core/email` ([spec 0009](../../docs/specs/0009-transactional-email/index.md)) |
| `src/email/values.ts` | Email templates, delivery statuses and fail reasons; they generate the `email_delivery` CHECKs |
| `src/email/delivery.ts` | `parseMailjetEvent` (one Mailjet event to a `DeliveryEvent`, codes only) and `applyDeliveryEvent`: the move rule for a delivery row, so a late or repeated event never moves it back |
| `src/oslo.ts` | `osloDay`: the calendar date in Europe/Oslo, shared by retention and due dates; `addDays`; `addMonths` (clamped to the month's last day); `osloWhen` (today, yesterday or a date, for the UI to word). Exported as `@gront-lys/core/oslo` |

## Commands

```bash
pnpm --filter @gront-lys/core typecheck
```

## Conventions

- Only Zod as a dependency. No framework, db, or I/O imports, and no reading the clock or randomness; pass `now` and ids in.
- Expected failures return `err('<code>')` with a string literal code; callers map it at the edge.
- One subpath export per domain (`./tenancy`, `./cases` and so on), each with an `index.ts` barrel. Add the export to `package.json` with the folder.
- The value lists in `values.ts` also generate the database CHECK constraints, so a change there needs a migration in the same change.
- A new case type is one `defineCaseType` file in `src/cases/types/`, added to `registered` in `src/cases/registry.ts`, then `pnpm db:generate` for the CHECKs it changes. `validateCaseType` must accept it. No other core code changes, but the web app needs its words in `apps/web/src/features/cases/labels.ts` (`labels.test.ts` fails without them).
- Access refusals return `not_found` for everything except `paused`, so a denial never reveals that a school exists.
- Permission rules live in two places only: who may see a case at all is `app_case_visible` in SQL (packages/db), everything else is `can` and `caseView` here. A new case type declares its permissions; it never writes permission code.
- A `MemberChange` key set to `undefined` means "write null"; write it through `memberColumns` in `@gront-lys/db`, since Drizzle's `.set()` skips undefined keys.

_Drafted by /sync from the introducing change, worth a quick human pass._
