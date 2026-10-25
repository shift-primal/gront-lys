# 0040. Form drafts: rationale

## Context

The faglig leder works in five minute gaps between lessons, mostly on a phone (about 95 percent of use is phone or tablet). Phone browsers drop background tabs to save memory and reload them when the person comes back. In the usertest of 2026-10-25 (Silje, T21 Nestenulykken) the conclusion she had typed on AVV-8 was gone after a student knocked on the window: the section had closed and the field was empty. She said she would write it on paper next time, which means the record and its timeline lose the text.

No form in `apps/web/src` keeps a draft. The only storage use is the invite token (`sessionStorage`) and the sidebar state (`localStorage`). The leave check (`UnsavedGuard`) asks before an in app move or a reload, but a phone that discards a tab fires no prompt, and nobody is there to answer one.

There are about 50 forms inside a school, of three kinds: `Section`s on a record (case, TEA, teacher card, school info), full pages that make a record (Meld, new follow up, new meeting, new hospitering, TEA report), and dialogs (the annual plan, the change notice, classes, competences, case moves and redaction, people, "Meld et problem"). Several forms make an id when they open so a double submit finds the first write, and edits carry the version they were read at for the stale check (spec 0003).

The text is personal data about students and teachers (spec 0018 AC-12 hints against health details). GDPR by design asks for the least storage that solves the problem, and the privacy page lists what the browser keeps.

## Options considered

### Option 1: localStorage, guarded (chosen)

Keep each draft in `localStorage` under the member id and form key, for at most 24 hours, removed on save, cancel, leave and sign out.

**Pros**:
- Survives everything a phone does to a tab: a discard and reload, the browser being killed in the background, and a restart.
- One synchronous write per change, no server load, no migration.

**Cons**:
- The text stays on the device after the tab is closed, until expiry or sign out; a shared browser left signed in keeps it.
- Shared across tabs of the same browser, so two tabs on one form share a draft.

### Option 2: sessionStorage (as the issue proposed)

The same hook over `sessionStorage`, which lives with the tab.

**Pros**:
- Gone as soon as the tab closes, so less data at rest.
- Per tab, so two tabs never mix.

**Cons**:
- When iOS ends Safari in the background (memory pressure, an app switch), restored tabs are not reliably given their old `sessionStorage` back, and that is exactly the phone case the issue is about. It can not be tested from here, so the fix might not fix it.

### Option 3: server drafts

Save drafts to the database (a `draft` table per member and form), like an autosave.

**Pros**:
- Survives a change of device; works across tabs and browsers.

**Cons**:
- A migration while two other threads build in parallel, a server function per keystroke burst, retention rules and an art. 30 entry, and personal data stored twice (draft and saved text). Far more than the problem needs.

### Option 4: save on every change (no drafts)

Make the forms save as you type.

**Pros**:
- Nothing to restore.

**Cons**:
- Every keystroke burst becomes a timeline event and a stale risk; half written conclusions become the record. It breaks the save model of spec 0005.

## Rationale

The issue exists because of the phone. Option 2 is the smallest change but its one weak spot is that phone case, so it could ship without solving the problem. Option 1 covers it, and the guards make the extra data at rest small: the draft is tied to the member, wiped at sign out, and never older than 24 hours. A working day is the longest gap that needs covering; a draft from yesterday that nobody came back to is safe to drop. The issue said session storage; Kasper's card on 2026-10-25 decides it (see Follow-up in index.md if it changes).

Every form in a school is covered because people will not remember which forms keep text; a rule that holds in some forms only is a rule they can not rely on, and with one hook each form is a few lines. Auth, account and invite forms stay out because they hold passwords, codes and tokens, and their text is short.

A brought back draft reopens where it was (section, page or dialog) because Silje did not know her form had closed; text she has to go looking for is close to lost. Focus is not moved on load, so no phone keyboard pops up over the page, and the line is announced politely. The draft keeps the version it was typed against, so the existing stale check and conflict view handle a draft someone else saved over; no new conflict UI is needed. Removing the draft on unmount handles "Forlat siden" without wiring the leave check: React unmounts on an in app move but not on a reload, which is exactly the difference wanted.

## Form inventory (2026-10-25)

Covered (school forms): `cases/` description, facts, entries, work, follow up, hospitering, meeting sections; report page (Meld); follow up page; move, redact, meeting move, more menu and hospitering flow dialogs. `tea/` sections, step sections, report page. `meetings/` new meeting page. `hospitering/` new hospitering page. `teachers/` card sections, approval section, competences. `school-info/` school sections, class dialogs. `planning/` plan dialogs (create, line, remove line, withdraw, lock, method, execution, redact, close, reopen). `change-notice/` notice dialogs. `people/` people page dialogs. `support/` report dialog.

Not covered: `auth/` (sign in, forgot, reset, code step), `account/` (password, two factor, step up, email, password dialog), `invite/`, admin.
