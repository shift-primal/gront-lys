# 0040. Form drafts: keep what a person typed until they save or cancel

**Date**: 2026-10-25
**Status**: Accepted (Kasper picked local storage for 24 hours, every school form, and reopening dialogs too, on 2026-10-25)

Builds [issue 234](https://github.com/shift-primal/gront-lys-app/issues/234) (from the usertest of 2026-10-25, Silje T21). Amends [spec 0005](../0005-design-system-ui-foundation/index.md) (`Section` can open with a kept draft) and [spec 0032](../0032-ui-rework-sanntid/index.md) AC-16 (the leave check stays, and "Forlat siden" also drops the draft). Builds on [spec 0003](../0003-case-model/index.md)'s stale check for a draft someone else saved over.

## Summary

Phones put a background tab away and reload it when the person comes back, so text typed into an open form is lost (Silje lost her conclusion on AVV-8 and said she would use a paper note next time). From now on every form inside a school keeps a draft in the browser's local storage (a small store the browser keeps on the device) while it holds unsaved input. After a reload the same section, page or dialog opens again with the text and a short line saying it was brought back. The draft is removed on Lagre, Avbryt, leaving the form, and sign out, and is dropped after 24 hours. Nothing reaches the server and there is no migration.

## Requirements

**User stories**:
- As a faglig leder on a phone, I want what I typed to still be there when I come back to the tab, so a knock on the car window does not cost me the conclusion.
- As a teacher reporting from the car, I want the Meld form to keep my text if the browser drops the page, so I do not give up and write it on paper.

**Acceptance criteria**:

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

## Decision

**Chosen option**: one shared draft hook over `localStorage`, keyed by member and form, wired into every school form, with `Section` and the dialogs opening again from it.

**Implementation skills**: `tanstack-form` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-form/`) · `vitest` (`antfu/skills`, `.claude/skills/vitest/`)

## Rationale

See [rationale.md](rationale.md).

## Feature design

**Data model sketch** (browser only, no database change):

| Key | Value |
|---|---|
| `gl_draft:<memberId>:<formKey>` | JSON `{ v: 1, savedAt: <epoch ms>, values: <the form's values>, base?: <version and/or open id> }` |

- `formKey` names the form and its record, built by one helper per form kind: `case:<caseId>:<section>`, `case:<caseId>:entries:<key>` (apart from the sections: a deviation has both "Ansvar og frist" and a Fakta entries section under the key `facts`), `report:<kind>`, `followUp:new:<from>:<decision or none>`, `meeting:new:<from>`, `hospitering:new:<from>`, `tea:new:<teacher or none>`, `caseDialog:<caseId>:<dialog>`, `plan:<year>:<dialog>:<lineId or new>`, `notice:<dialog>:<row or new>`, `school:<section>`, `class:<dialog>:<classKey or new>`, `teacher:<memberId>:<section>`, `teacherDialog:<memberId>:<dialog>:<row or new>`, `people:<dialog>:<row or new>`, `problem`. A page's dialogs share a prefix. The exact list is fixed in `features/drafts/keys.ts`.
- `values` is the TanStack Form values object (strings, booleans, string arrays). On restore every field in the form's default values takes the draft's value only when the type matches; a draft with no matching field is dropped.
- `base` is what the form must send with the save: the section version it was read at (AC-6) and the id made when it opened (AC-3, AC-4), case entries included. It is pinned when the form first holds unsaved input, so a stale answer (which reloads the page's data) or a later keystroke cannot move the stored draft onto the newer version; "Behold mine" moves the pin to the newest. A form whose base is page state rather than a version (the entry a correction is for) passes `follow` and stores it as it is now. A form typed before any version existed stores `null`, so the reload checks against "none" too.

**State transitions** (per form): none → kept (first input that differs from saved) → removed (save, Avbryt, leave, back to saved, sign out, expiry). A reload keeps it; the next load brings it back (AC-1).

**API surface**: no server function. One field is added to the school layout's `openSchool` answer: `memberId` (the member's own id, already known to the server as `scope.memberId`).

Client modules in `apps/web/src/features/drafts/`:

| Module | What it does |
|---|---|
| `draft.ts` (pure) | `draftKey(memberId, formKey)`, `encodeDraft(values, base, now)`, `decodeDraft(raw, defaults, now)` (parses, checks `v`, the 24 hour age and field types; `undefined` when unusable) |
| `storage.ts` (edge) | `readDraft`, `writeDraft`, `removeDraft`, `latestDraft(prefix)`, `pruneDrafts(now)`, `clearDrafts()`; every call in try/catch, a failure is a no op (AC-9) |
| `use-draft.ts` | `useDraft({ formKey, form, base, enabled })`: subscribes to the form store, writes on every change while dirty and removes when not, writes again on `pagehide` and on `visibilitychange` to hidden; on mount reads the draft once, sets the fields and returns `{ restored, base, againstNewest }` (`base()` is the draft's base while a brought back draft is open; `againstNewest()` moves past it after a stale answer, for "Behold mine"); removes the draft on unmount (an in app leave) |
| `use-draft-reopen.ts` | `useDraftReopen(prefix, reopen)` for a page that holds its dialogs' state: on mount the newest fresh draft under the page's prefix is handed to `reopen` as its key parts, which opens that dialog for that row or answers false when the row is gone; every other draft under the prefix goes. `useDraftOpen(formKey, open)` for a dialog that holds its own open state |
| `draft-scope.tsx` | `DraftMember` context: the school layout passes `memberId`; outside a school there is none and `useDraft` does nothing (AC-8) |

`Section` (packages/ui) gains `restored?: boolean`: when it turns true while reading, the section enters edit mode without moving focus, scrolls into view and shows `strings.restored` (a new `UiStrings` entry) in its info status until the next save or cancel.

**Value sourcing**:

| Action | Value | Source |
|---|---|---|
| Keep a draft | member id | `openSchool` answer `memberId` (added), through `DraftMember` |
| Keep a draft | form key | `features/drafts/keys.ts` helper, from the record id the form already has (caseId, year and lineId, teacher member id, class key) |
| Keep a draft | values | the form's TanStack Form store |
| Keep a draft | `savedAt` | `Date.now()` in the hook (the edge), passed into `encodeDraft` |
| Keep a draft | base version | the version the form already sends (`expectedSectionVersion`, `expectedVersion`, plan line `version`) as shown when the draft was first kept |
| Keep a draft | open id | the `useState(() => crypto.randomUUID())` id the form already makes |
| Bring back | which section opens | a draft exists for that section's form key and the section is offered |
| Bring back | which dialog opens | `useDraftReopen` over `latestDraft('<page prefix>')`: the newest `savedAt` under the page's key prefix whose row still exists; for a dialog that holds its own state, `useDraftOpen` on its own key |
| Bring back | the line | `draft_restored` message |
| Expire | 24 hours | a constant `draftMaxAgeMs` in `draft.ts` |
| Sign out | all drafts | `clearDrafts()` called in `signOut` before the request |

**Key invariants**:
- A draft never leaves the browser and is never logged or sent to Sentry.
- A brought back save always carries the draft's `base`, so the stale check sees the version the text was written against.
- Forms outside a school, and fields of type password, never reach `useDraft`.
- Reading storage happens only in effects, so the server render and the first client render match (no hydration mismatch).

**Security model**: the draft lives only on the person's device, under their member id, for at most 24 hours, and is wiped at sign out. It holds what the page already showed or what the person typed, so it adds nothing an attacker with script access to the page could not read anyway (strict CSP stays as is). The privacy page says so (AC-12). It is functionality the person asks for by typing, so it needs no consent banner, like the session cookie.

**Configuration required**: none.

**Critical test scenarios**:
- Happy path (unit, `draft.test.ts`): encode then decode gives the values back; a 25 hour old draft, a wrong `v`, bad JSON and a type mismatch decode to `undefined`, verifies **AC-1**, **AC-7**.
- Storage failure (unit, `storage.test.ts`): a throwing `localStorage` leaves every call a no op, verifies **AC-9**.
- Section: `restored` opens edit mode in an effect, which a server render test cannot see, so the reload e2e checks it (open, the line, focus left alone), verifies **AC-2**.
- Reload (e2e, `drafts.spec.ts`, phone width): type in "Skriv konklusjonen", reload, the section is open with the text and the line; Lagre removes the draft and a reload shows the read view, verifies **AC-1**, **AC-2**, **AC-5**.
- Meld (e2e): type on Meld, reload, the text is back, submit makes one case, verifies **AC-3**.
- Dialog (e2e): type in a plan line dialog, reload, the same dialog is open with the text, Avbryt removes the draft; the same for "Meld fra om et problem", whose dialog holds its own state, verifies **AC-4**, **AC-5**.
- Stale (e2e or integration of the form): keep a draft, save the same section from a second context, reload and save: the conflict view shows, verifies **AC-6**.
- Sign out (e2e): keep a draft, sign out, sign in: no draft, verifies **AC-7**.

## Build plan

The build approach is Tracer Bullet: one form end to end first, then every other form.

*Milestone 1: the thread, sections and new pages*

1. `features/drafts/` (`draft.ts`, `storage.ts`, `use-draft.ts`, `draft-scope.tsx`, `keys.ts`) with unit tests, satisfies **AC-1**, **AC-7**, **AC-9**
2. `memberId` on `openSchool`, `DraftMember` in the school layout, `pruneDrafts` on load, `clearDrafts` in `signOut`, satisfies **AC-7**, **AC-8**
3. `Section` `restored` prop, `UiStrings.restored`, the `draft_restored` message, satisfies **AC-2**
4. The tracer: the deviation conclusion section on a case (the usertest case) end to end, with the e2e reload test, satisfies **AC-1**, **AC-2**, **AC-5**, **AC-6**, **AC-11**
5. Every other case and TEA section, the teacher card, competences and school info sections, satisfies **AC-1**, **AC-2**, **AC-5**, **AC-6**, **AC-10**
6. Meld and the other new pages, keeping their open id, satisfies **AC-3**
7. The privacy page line, satisfies **AC-12**

*Milestone 2: dialogs*

8. `useDraftReopen(prefix)` for pages that hold dialog state and `useDraftOpen(formKey)` for dialogs that hold their own, then the plan dialogs, the change notice dialogs, class dialogs, the case dialogs (move, redact, meeting move, more menu, hospitering flow), people and "Meld et problem", satisfies **AC-4**, **AC-5**, **AC-8**
9. The dialog e2e test and the targeted unit tests, satisfies **AC-4**

## Consequences

**Positive**:
- Interrupted typing on a phone is no longer lost, in every school form, with one rule people can trust.
- The stale check now also guards a draft brought back after a long gap.

**Negative / tradeoffs**:
- Text about students and teachers sits on the device for up to 24 hours after the person stopped typing, even after the tab is closed. Sign out wipes it, and another account cannot see it, but a shared office browser left signed in keeps it.
- Every form gets a key and a few lines of wiring, and every future form must remember to use `useDraft` (the `/check` review should ask).
- A dialog opening by itself on load is new behaviour; only one comes back per page.

**Neutral**:
- No migration, no server function, no env var.
- Two tabs on the same form share one draft; the last change wins.

## Follow-up

- [Issue 254](https://github.com/shift-primal/gront-lys-app/issues/254): drafts for the two plain state forms, lighter writes, deeper checks of array fields.
- `/sync` after merge: a line in `apps/web/AGENTS.md` that every new school form uses `useDraft`, and the scope line for issue 234.
