# 0032. UI rework (Sanntid): new tokens, shell, information architecture and page patterns on every page

**Date**: 2026-10-22
**Status**: Done

Condensed on 2026-10-24. The full original (user stories, feature design with the component table, API surface and value sourcing, test scenarios, build plan, migration plan, the token table `0032-tokens.md`, rationale with the prototype history, verify plan) is at [git 0cb024c](https://github.com/shift-primal/gront-lys-app/tree/0cb024c01c7754cedea2db1b154da69648744165/docs/specs/0032-ui-rework-sanntid). Built in #201 (M1 to M4); the visual target is [docs/design/sanntid/prototype.html](../../design/sanntid/prototype.html) (v9), and where it differs, this spec wins.

[Spec 0034](../0034-today-gaps-upcoming/index.md) changes AC-9 and AC-10: the readiness board's red rows and a missing annual plan are rows in Neste, the band's link speaks only of the yellow gaps, and Senere looks 90 days ahead with the plan's months and dates and the dated gaps.

## Summary

Every page moved to one look called Sanntid before the first school: light and calm, a green main colour on accents only, square rows edge to edge with a countdown, a status band at the top of I dag, and a case's steps drawn as a route line. The menu is regrouped: one I dag, one Saker list for every kind of case, one Meld entry, a tab bar chosen per role, and on desktop a list with the open record beside it. It replaced the 2026-10 handoff and the look of [spec 0005](../0005-design-system-ui-foundation/index.md), whose behaviour rules all stay. An Impeccable critique (23 of 40, 2026-10-22) and a prototype loop with Kasper (v1 to v9) settled the direction.

## Decision

Rework in place, one new token set, a regrouped shell, and four end to end milestones, with production promoted only after M4.

- **Green main colour** `#007450` (runner up: navy). Status green is a different, yellower shade and always carries an icon and a word; dark surfaces are neutral charcoal.
- **Focus stays blue**: a green ring would vanish on a green button.
- **ToggleChip pressed** is filled `--c-primary` with weight 600 and `aria-pressed`. **Status chips** replace the round `Badge`: square, icon plus word.
- **Filtrer** is a bottom `Drawer` on Base UI Dialog, a centred dialog from 1024px.
- **Avatar stays round** (Kasper's choice), outlined as an inset ring.
- **Router pending**: `defaultPendingMs` and `defaultPendingMinMs` 300, so skeletons never flash.
- **The collapsible desktop sidebar is gone.**
- **"Vis flere" cursor**: the last row's sort key, number and id plus the filters, one opaque `after` param, ignored when the filters change.
- **One record address**, `/saker/$reference?fra=` (Kasper's choice after the cross check): one canonical link for emails, one not found pane.
- No schema change, no new permission: `listSaker` reads through `app_case_visible` and `schoolHandler`, and an integration test held its set per role equal to the five old lists before they went.
- Components (`packages/ui`, no text of their own): new `BrandMark`, `ListRow`, `KindBadge`, `Countdown`, `StatusBand`, `RouteLine`, `FactsStrip`, `Fold`, `Panel` (replaces `Card`), `ActionBar`, `PaneHint`, `FieldMore`, `ReceiptBand`; `Button` gains `meld`; the rest restyled; `Card`, `StatTile`, `IconTile` and `Segments` retired.
- Core: `todayStatus`, `splitToday` (inbox), `countdownView` (cases), `caseUrgencyKey` (Saker sort and cursor), `parseReference` accepting a space.

## Rejected options

- **Restyle only, keep the information architecture**: leaves the critique's three P1 findings (no status, flat menu, long case page), and a later IA change would rework the same pages twice.
- **A parallel token set, page by page**: two systems and two sets of contrast and literal tests to keep in step.
- **Layer by layer milestones**: nothing seen on a real page until M3; against Tracer Bullet.
- **Navy main colour**: safer for status, but Kasper chose green after trying both in the prototype.
- **A nested record route under each list**: two canonical links per case and double the route code.
- **v7's departure board look** (dark, condensed type, a huge countdown hero): rejected by Kasper as too heavy; none of it returns.

## Acceptance criteria

*Foundation*
- **AC-1** (tokens): `tokens.css` holds the Sanntid roles and values, light and dark, and nothing of the retired set; every pair it adds is in `contrast-pairs.ts` and passes (4.5 to 1 text, 3 to 1 controls, icons, focus). `no-literals`, `tokens`, `contrast`, `design-md`, `no-text` and the Oxlint `shadcn/*` rules stay green.
- **AC-2** (type): Figtree variable, self hosted through `@fontsource-variable/figtree`; Public Sans gone; only the seven sizes and the label style; tabular figures for counts and countdowns; every request stays on the app's origin.
- **AC-3** (colour rules): red, amber and green fills only for status; kind badges only on kind tokens; `--c-primary` for actions and the current place only; no green surface in dark mode; a status always shows an icon and a word.
- **AC-4** (brand mark): `BrandMark` draws "Én linse", a 32px tile with one lit lens, decorative; `favicon.svg`, `social-card.png` and the email header come from it.

*Shell*
- **AC-5** (header): one `header` band in `--c-head` with the mark, "Grønt Lys", "<school> · <role>" and the account button (initials). Its menu: name and role, Konto, Tema (Lys, Mørk, System), Bytt skole (more than one school), Meld fra om et problem (spec 0031), Logg ut; Escape or a click outside closes it and focus returns. A page under an open school that is missing or not for the role keeps the shell and says "Fant ikke siden" with "Til I dag" (`SchoolNotFound`); a school that did not open keeps spec 0027 AC-11's plain page.
- **AC-6** (grouped navigation): `nav.ts` holds the groups (top: I dag, Saker; "Plan og folk"; "Skolen"; "Konto"), each item with its roles, only routes that exist. A group with no item for the role is hidden, and a group left with one item joins the top group (`navFor`).
- **AC-7** (desktop sidebar, from 1024px): 240px, Meld on top, the groups with capital labels, Konto at the bottom; the current item is bold `--c-primary` with a 1.5px inset outline, no fill or edge bar.
- **AC-8** (phone tab bar, below 1024px): five tabs per role (leader: I dag, Saker, Meld, Årsplan, Meny; deputy lead: Min plan for Årsplan; teacher: Mitt kort; office: Møter). Meld is a 48px round `--c-meld` button rising out of the bar; the current tab has bold text and a 3px line above. Meny lists the role's groups plus Konto.

*I dag*
- **AC-9** (status band): `/s/<slug>/i-dag` opens with an edge to edge band. Overdue (row countdown late, never backfill or a held hospitering, plus the leader's overdue plan lines), soon (badge `due`) and waiting (the rest of Neste) are each counted once. Forfalt, Snart frist or I orden from the counts and readiness; icon, word in capitals, one lead sentence, and a counts line of the counts above 0 ("Venter på deg n" when it stands alone). A readiness failure never makes it Forfalt. Text keeps the gutter from the fill's edges. (Spec 0034 changes the readiness link.)
- **AC-10** (Neste and Senere): Neste holds the inbox groups forfalt to venter plus `PLAN` rows (replacing spec 0025 AC-15's Innboks line), most urgent first, headed "n venter på deg"; Senere is a closed fold of planlagt and invitert items, undated last. The nav count is the length of Neste and a test holds `countInboxCases` equal to `splitToday`. (Spec 0034 widens Neste and makes Senere 90 days.)

*Lists and rows*
- **AC-11** (one row pattern): every list is built from `ListRow` (lead, title, muted second line, trail; at least 72px; hairlines; edge to edge on a phone); a row that opens something is one link whose name holds reference, title, second line and countdown. Klasser and Godkjenninger stay a restyled `Table`, stacked on a phone.
- **AC-12** (kind badge): `KindBadge` shows "TEA 3" (a non case item its code alone, "PLAN"), hidden from screen readers; everywhere else the reference stays "TEA-3", and the parser also accepts a space.
- **AC-13** (countdown): `Countdown` in Oslo days through `daysLeft`: "N dager over" in danger, "i dag", "i morgen", "om N dager" (2 to 13), the short date from 14, "ingen frist", "lukket", "avbrutt", "etterregistrert" (never red); 0 to 7 days in warning. A meeting or hospitering reads "dato", "referat mangler" in warning, and a held event reads its date, never late. First match wins: closed, cancelled, referat mangler, ingen frist, held, then the distance. The TEA `Segments` is retired.

*Saker*
- **AC-14** (Saker list): `/s/<slug>/saker` lists every case the member may see from `listSaker`; kind chips (hidden when the role sees none of a kind); a Filtrer sheet with Status, Ansvarlig and Klasse, "Filtrer (n)"; all in search params (`type`, `status`, `owner`, `class`). Open: overdue first, then due date, undated last, then newest; closed: latest closed first. "50+" past 50; "Vis flere" loads 50 more and focuses the first new row; a cursor from another filter set starts on page one.
- **AC-15** (Møter): `/s/<slug>/moter` keeps its own list with Kommende and Tidligere tabs, its filters in the same Filtrer sheet; meetings also show under the Møter chip; Logg's filters use the sheet too.

*Records and the split view*
- **AC-16** (split view): one record address `/saker/$reference`, with `fra` (i-dag, moter, default saker) picking the list beside it and the back link. From 1024px the list (5fr) and record (6fr) sit side by side, the list's edge shading the record (`--sh-pane`); below, the record replaces the list. The teacher card works the same under `laerere/route.tsx`. The open row sinks to `--c-bg` with an inset outline and `aria-current`; the panes fill the height under the header; an empty pane shows one quiet line; the list loader serves stale while it revalidates; an open edit asks before leaving; missing and hidden records read the same "Fant ikke saken"; a move that hides the case returns to the `fra` list.
- **AC-17** (record shape): kind badge, `h1`, a status chip from `recordState` (where the case stands, never the deadline), a facts strip (Frist, Ansvarlig, Steg) that turns into rows on a phone when a word does not fit (`stacksOnPhone`), the route line, the one primary action (or, while the move needs a section the viewer can see written first, "Skriv …" opening that section, which comes first), sticky above the tab bar on a phone, secondary moves under it, the description, the kind's sections as folds, Historikk folded last. The teacher card follows the same shape.
- **AC-18** (route line): `RouteLine` draws the kind's steps from the registry with `aria-current="step"`; "Avbrutt" is a chip, not a stop; first and last stops sit on the content edges; it advances in `--motion-slow`; six stops fit at 390px.

*Meld and forms*
- **AC-19** (Meld): `/s/<slug>/meld` asks "Hva har skjedd?" and lists the kinds the member may create, each opening `/meld/avvik`, `/meld/tea`, `/meld/tiltak`, `/meld/hospitering` or `/meld/mote`. After a save a receipt band shows the kind badge and "Åpne saken", "Se Saker", "Meld noe annet"; focus goes to the heading and the form id renews; `fra`, `vedtak` and `laerer` still prefill.
- **AC-20** (form rule and focus): required fields always visible, optional ones behind one "Flere detaljer" fold that opens itself on a value or error; fields 24px apart; the 3px `--c-focus` ring follows the element's radius; controls are `--control-h` high.

*Look and states*
- **AC-21** (elevation and motion): rows, panels and bands flat with hairlines; tab bar, action bar, Meld and a pressed row raised; overlays use the overlay shadow. Folds open in `--motion-base`, menus fade and scale in, a row leaving a list folds away in `--motion-slow`; all motion stops under reduced motion.
- **AC-22** (loading): past 300ms, three row shaped skeletons (or the record head in the right pane); faster loads show nothing; "Laster" once.
- **AC-23** (old addresses): each old route only redirects in `beforeLoad` (`/innboks` and the school root to `/i-dag`; the five lists to `/saker?type=…`; `/sak/$reference` to `/saker/$reference`; `/meld-avvik` and the `*/ny` routes to `/meld/…` keeping `fra`, `vedtak`, `laerer`), mapping status, owner and class params and dropping the other old filters. Nothing links to an old address.
- **AC-24** (every surface): sign in, invite, password, two step, Konto, admin and the public pages use the same tokens and components; public pages have the header band and no tab bar; outside a school (`data-framed`) edge to edge parts close their sides with a hairline (`framed`), a part inside another (`data-edge`) leaves its sides to it.
- **AC-25** (emails): every template keeps its text and gets the header band with the mark, a white body, one primary button, Figtree with a fallback, light only; colours through `pnpm email:colors`.

*Proof and docs*
- **AC-26** (the four named checks): Playwright on every route in `routes.ts`: the header holds the mark and wordmark; text in a filled band keeps the gutter; the route line's ends meet the content edges within 1px; a focused control keeps its radius and fields sit 24px apart.
- **AC-27** (accessibility holds): spec 0005's checks on every route at 390px and 1280px, light and dark: axe clean, no sideways scroll at 390px and 320px, text spacing, forced colours, keyboard, focus to `main` on a route change.
- **AC-28** (docs): `design.md` describes Sanntid and repeats no value; the handoff README says it is superseded (its copy, screen inventory and GDPR rules still hold); `docs/design/screens.md` lists the new routes; `/styleguide` shows every component in every state.

## Key invariants

- No colour, size, radius, shadow or duration literal outside `tokens.css`, and no text in `packages/ui`.
- A status is never told by colour alone; a kind colour never stands for a status.
- The band, the I dag count and Neste come from the same functions, so no two places disagree.
- Old addresses only redirect; the nav lists only routes that exist; `/styleguide` stays dev only.
- A missing and a hidden record give the same answer; Saker shows a role exactly what the old lists did.

## Gotchas

- Green as the main colour sits close to "I orden" green: keep status chips and bands visibly unlike buttons, and never drop the icon and word.
- The Neste count is SQL mirroring a core function; only the equality test catches drift.
- The split view's unsaved edit guard is one blocker in the record route; the record pane is keyed by reference, so a new row remounts it.
- A held meeting or hospitering is past its date by design (it reaches its writing step after the date); its countdown must stay neutral.
- `--width-page` is retired: rows and panels run to the column's edges, and the split fills the screen height (`--size-split-h`).
- Several old filters (avvik severity and category, teacher, dates) were dropped by the redirects and may be missed.

## Where it lives

- Tokens and kit: `packages/ui/src/styles/tokens.css`, `packages/ui/src/components/` (`list-row.tsx`, `kind-badge.tsx`, `countdown.tsx`, `status-band.tsx`, `route-line.tsx`, `facts-strip.tsx`, `fold.tsx`, `panel.tsx`, `action-bar.tsx`, `pane-hint.tsx`, `field-more.tsx`, `receipt-band.tsx`, `brand-mark.tsx`), `packages/ui/tests/`
- Shell: `apps/web/src/features/shell/` (`nav.ts`, `app-shell.tsx`, `sidebar.tsx`, `tab-bar.tsx`, `menu-page.tsx`, `account-menu.tsx`, `split-panes.tsx`, `unsaved-guard.tsx`, `not-found.tsx`)
- I dag: `apps/web/src/features/inbox/` (`today-page.tsx`, `load-today.ts`), core `packages/core/src/inbox/today.ts`
- Saker and records: `apps/web/src/features/cases/` (`saker-page.tsx`, `saker-actions.ts`, `split-view.tsx`, `case-page.tsx`, `old-addresses.ts`, `return-to-list.ts`), core `packages/core/src/cases/saker.ts` and `countdown.ts`, db `packages/db/src/case-list.ts`, routes `apps/web/src/routes/s/$schoolSlug/saker/`
- Meld: `apps/web/src/features/meld/`, routes `apps/web/src/routes/s/$schoolSlug/meld/`
- Emails: `packages/email/`; docs: [design.md](../../../design.md), [screens.md](../../design/screens.md)
- Tests: `apps/web/e2e/sanntid.spec.ts`, `saker.spec.ts`, `shell.spec.ts`, `patterns.spec.ts`, `a11y.spec.ts`

## Open

- Remove the redirect routes: [#202](https://github.com/shift-primal/gront-lys-app/issues/202).
- An index for the Saker urgency order: [#203](https://github.com/shift-primal/gront-lys-app/issues/203).
- Search across Saker: [#138](https://github.com/shift-primal/gront-lys-app/issues/138). A "Klar for tilsyn" view: [#147](https://github.com/shift-primal/gront-lys-app/issues/147).
