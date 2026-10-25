# 0040. Form drafts: keep what a person typed until they save or cancel

**Date**: 2026-10-25
**Status**: Done

Condensed on 2026-10-25. The full original (user stories, feature design, value sourcing, test scenarios, build plan, consequences, and the rationale with the four options) is at [git d048ce0](https://github.com/shift-primal/gront-lys-app/tree/d048ce0/docs/specs/0040-form-drafts). Built in #251, both milestones and the review fixes in one PR; no migration.

Builds [issue 234](https://github.com/shift-primal/gront-lys-app/issues/234) (from the usertest of 2026-10-25, Silje T21). Amends [spec 0005](../0005-design-system-ui-foundation/index.md) (`Section` can open with a kept draft) and [spec 0032](../0032-ui-rework-sanntid/index.md) AC-16 (the leave check stays, and "Forlat siden" also drops the draft). Builds on [spec 0003](../0003-case-model/index.md)'s stale check.

## Summary

Phones put a background tab away and reload it when the person comes back, so text typed into an open form was lost (Silje lost her conclusion on AVV-8). Every form inside a school now keeps a draft in the browser's local storage while it holds unsaved input. After a reload the same section, page or dialog opens again with the text and a short line saying it was brought back. The draft is removed on Lagre, Avbryt, leaving the form, and sign out, and is dropped after 24 hours. Nothing reaches the server.

## Decision

One shared hook, `useDraft`, over `localStorage`, keyed `gl_draft:<memberId>:<formKey>` and holding `{ v: 1, savedAt, values, base }`, wired into every school form. `Section` gains `restored`, which opens edit mode without moving focus; pages and dialogs show the `draft_restored` line. A page that holds its dialogs' state reopens the newest one with `useDraftReopen(prefix, reopen)`; a dialog that holds its own state uses `useDraftOpen(formKey, open)`. Kasper picked local storage for 24 hours, every school form, and reopening dialogs too, on 2026-10-25.

## Rejected options

- `sessionStorage`, as the issue proposed: iOS does not reliably give a tab back its session storage after ending Safari in the background, which is the exact case the issue is about.
- Drafts on the server: a migration, a server call per keystroke burst, retention rules and the text stored twice; far more than the problem needs.
- Saving on every change: half written text becomes the record, every burst a timeline event, and it breaks spec 0005's save model.

## Acceptance criteria

- **AC-1** (kept): while a covered form (AC-8) holds input that differs from what is saved, the browser keeps a draft of its values. A reload, the phone dropping and reloading the tab, or the browser restarting brings the same form back open with those values, for the same member in the same school, within 24 hours of the last change.
- **AC-2** (sections): a `Section` with a draft opens in edit mode on load with the draft's values and the line "Teksten du ikke hadde lagret er hentet tilbake. Lagre for å beholde den." (`draft_restored`) in its status area, announced politely. The section scrolls into view; focus is not moved (no keyboard pops up). Several sections on one record may each come back.
- **AC-3** (new pages): Meld (`/meld/…`), the new follow up, new meeting, new hospitering and the TEA report page fill from their draft when the same address opens again, with the same line above the form. The id a page makes when it opens (the double submit guard) is kept in the draft, so a submit after a reload never makes two records.
- **AC-4** (dialogs): a dialog form with a draft opens again on load with its values and the same line. A dialog for one row (a plan line, a class, a competence) opens for that row. Only one dialog comes back per page, the one changed last; the id it made when it opened is kept, as in AC-3.
- **AC-5** (removed): the draft is removed when its save succeeds, on Avbryt or closing the dialog, when the person leaves the form inside the app (after "Forlat siden" when the leave check asked), and when the input is changed back to what is saved.
- **AC-6** (someone else saved): a draft keeps the version it was typed against. Saving a brought back draft after someone else saved the same section answers `stale` and shows the existing conflict view (spec 0003, "Se endringene", "Behold mine"), never writing over silently.
- **AC-7** (whose): a draft is stored under the member id (one account in one school), so another account, or the same person in another school, never sees it. Sign out removes every draft in the browser. A draft older than 24 hours is never shown, and every school page load removes expired ones.
- **AC-8** (which forms): every form inside `/s/<slug>/` is covered, plus "Meld et problem" (spec 0031). Never covered: sign in, forgot and reset password, two factor codes and setup, step up, password and email change, the invite page and the admin pages. No draft ever holds a password, a code or a token. A form with nothing to type (a confirm, a role pick, copying a link) keeps nothing. Three dialogs keep nothing on purpose: a case's "Fjern innhold" (opened from several places on one page, so a reload could not tell which to open, and its text is a reason for removing), the change notice's confirm only "Start" and "Send", and the TEA dialog on the readiness board (the same dialog under Klasser keeps its draft). Two forms built on plain React state, not TanStack Form, keep nothing yet: the teacher card's class authorisations and the TEA "Start retting" reason ([issue 254](https://github.com/shift-primal/gront-lys-app/issues/254)).
- **AC-9** (no storage): when local storage is missing, full or refused (private mode, blocked site data), every form works exactly as today and no error is shown.
- **AC-10** (gone or locked): a draft for a form the page no longer offers (the case closed, the role changed, the record deleted, the school closed read only) is never shown or applied, and expires on its own.
- **AC-11** (leave check): the leave check (spec 0005 AC-8, spec 0032 AC-16) still asks before leaving or reloading with unsaved input; its text does not change.
- **AC-12** (privacy page): `/personvern` lists the drafts under "Informasjonskapsler": "Tekst du har skrevet i et skjema, men ikke lagret ennå, så den ikke går tapt hvis siden lastes på nytt: i nettleseren din til du lagrer, avbryter eller logger ut, og høyst i 24 timer." (`privacy_cookies_drafts`).

## Key invariants

- A draft never leaves the browser and is never logged or sent to Sentry.
- A draft pins the base it was first typed against (the version, the open id), so a stale answer and the page reload it causes cannot move the stored draft onto the newer version; a brought back save sends that base, and "Behold mine" (`againstNewest`) moves the pin to the newest. A base that is page state, not a version (the entry a correction is for), passes `follow` and is stored as it is now.
- A new record's id is made when the form starts and kept in the draft (Meld, the new pages, case entries, plan lines), so a submit after a reload makes one.
- Storage is read only in effects, so the server and first client render match; every storage call is a no op on failure (AC-9).
- Forms outside a school get no `DraftMember`, so `useDraft` does nothing there (AC-8).

## Gotchas

- Every form key must be unique on its page: a deviation has both "Ansvar og frist" and a Fakta entries section under the key `facts`, so entries use `caseEntries`. A form's restore drops a stored draft that matches none of its fields, so two forms on one key delete each other's text.
- A form whose `defaultValues` change on every render (a `crypto.randomUUID()` in the defaults) loops forever once `useDraft` subscribes to its store; keep such ids in `useState`.
- A key must name what the form was opened for (the TEA report's teacher, the follow up's decision), or a draft comes back over another prefill.
- A reload now brings unsaved input back, so an e2e that types, then opens the page again, sees the draft (`school-info.spec.ts`).
- A controlled textarea's value is in its text content at once, so an e2e must wait for a save to land (the section back in read mode) before closing that browser context.

## Where it lives

- `apps/web/src/features/drafts/`: `draft.ts` (pure codec), `storage.ts`, `use-draft.ts`, `use-draft-reopen.ts`, `draft-scope.tsx`, `keys.ts`
- `apps/web/src/features/cases/section-draft.ts` (case sections and dialogs), `packages/ui/src/components/section.tsx` (`restored`)
- Tests: `apps/web/tests/features/drafts/`, `apps/web/e2e/drafts.spec.ts`

## Open

- [Issue 254](https://github.com/shift-primal/gront-lys-app/issues/254): drafts for the two plain state forms, lighter writes, deeper checks of array fields, a second tab after sign out.
