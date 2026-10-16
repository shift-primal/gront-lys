# Review, feat/one-login-across-schools, 2026-10-16

**Reviewed by**: Sonnet 5.5 (author on unknown)
**Scope**: 10 files, branch vs origin/main
**Verdict**: Approve with nits

## Summary
Adds a school switcher (radio group) to the account menu for people with two or more schools, moves the school name into the top bar (with role from 1024px, under the title below), relabels the read-only state "Nedlagt, kun lesing" per spec 0002, and adds Playwright coverage with axe. No migration, no new server function (reuses `mySchools`, which keeps the permission wrapper). The change is small and consistent with the conventions; the issues are minor.

## Minor
### 🟡 School list is fetched once per menu mount and never refreshed, `apps/web/src/features/shell/account-menu.tsx:68`
**Problem**: `switchableSchools()` runs in a mount effect and its failure is swallowed (`catch` returns `[]`). A transient error, or a school added after mount, hides the switcher until a full reload, with no signal to the user.
**Why it matters**: the switcher silently disappears, which looks like the feature is broken; also every page frame costs one extra server call.
**Suggested fix**: refetch when the menu opens (or on `onOpenChange`), or move the list into the route/root loader or TanStack Query once that lands; at least keep the catch from hiding programming errors.

### 🟡 Switcher on pages without an open school has no checked item, `apps/web/src/features/shell/page-frame.tsx:34`
**Problem**: `PageFrame` renders `AccountMenu` without `schoolSlug`, so on /konto and similar pages the radio group has `value=''` and nothing is checked, yet the items behave as "switch to" and are announced as radios.
**Why it matters**: minor a11y/semantics oddity; acceptable but untested (e2e only covers the in-school case).
**Suggested fix**: either accept and cover with an e2e step on /konto, or render plain menu items when no school is open.

### 🟡 Paused schools are offered as an inbox target, `apps/web/src/features/shell/account-menu.tsx:80`
**Problem**: `switchTo` always navigates to `/s/$schoolSlug/innboks`, including for `paused` and `read_only` schools. The picker links to `/s/<slug>`, which presumably resolves the landing; the switcher hard-codes the inbox.
**Why it matters**: if a paused school's inbox is blocked for this role, the user lands on an error rather than the explanatory page. Not verified here; the e2e paused case is only exercised through the picker.
**Suggested fix**: navigate to `/s/$schoolSlug` like the picker, or confirm the inbox handles paused and read-only gracefully and add an e2e for it.

### 🟡 No unit coverage for the new switcher logic, `apps/web/src/features/shell/account-menu.tsx:80`
**Problem**: `switchTo` guards (non-string, same slug, unknown slug) and the `schools.length > 1` condition are tested only through the happy-path e2e. The single-school case (no switcher shown) and closed-school label in the menu have no assertion.
**Why it matters**: test signal is configured; branching logic is untested at the lower level.
**Suggested fix**: add an e2e/test for a one-school person (no "Bytt skole" group) and for the "Nedlagt, kun lesing" marker inside the menu (`/test` already queued in scope).

## Nits
- ⚪ `apps/web/src/features/shell/app-shell.tsx:51`, the new comment is glued onto the existing shell comment block; separate them so the "From 1024px a left sidebar" sentence still reads as one paragraph.
- ⚪ `apps/web/src/features/shell/app-shell.tsx:111`, the sidebar no longer shows the school name; when collapsed or not, the name now lives only in the top bar. Fine, but `school` is still used in the sidebar? Remove any now-unused references if present.
- ⚪ `packages/ui/src/components/menu.tsx:111`, `MenuGroupLabel` is only wired to the radio group by Base UI context when it is a child of `RadioGroup`/`Group`; the e2e finds the group by name, so it works, but a comment saying the label must sit inside the group would help.
- ⚪ `apps/web/e2e/school-switch.spec.ts:77`, `leader.schools[0]?.name ?? 'missing'` is a quiet fallback; use the same throw-if-missing pattern as the first test.
- ⚪ `docs/scope/access.md`, the scope line says the notifications part of "Done when" is covered, but no notification feature exists yet; note that only the inbox is per school so far.

## Strengths
- Reuses `mySchools` (already behind `accountHandler` with two factor required) instead of adding a new endpoint; the client guard in `switchTo` also rejects unknown slugs, and server-side school access still decides the real permission.
- Accessible choice: native radio-item semantics, visible group label, `aria-checked` for the open school, axe run with the menu open, and a 390px overflow check.
- All new text goes through Paraglide; `closeOnClick` is an opt-in prop so the theme menu behaviour is unchanged; the spec 0002 consequence (closed school label) is honoured.

## Test coverage
Playwright covers the switch both ways with a live session, the role/school header on desktop, the phone header and no horizontal overflow, the per school inbox, and axe on the open menu; the old read-only label assertion was updated. Not covered: single-school person (no switcher), pages outside a school (`schoolSlug` undefined), paused school entries in the menu, and the failure path of `switchableSchools`. I did not run the suite.
