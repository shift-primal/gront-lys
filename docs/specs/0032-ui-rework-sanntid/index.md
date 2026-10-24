# 0032. UI rework (Sanntid): new tokens, shell, information architecture and page patterns on every page

**Date**: 2026-10-22
**Status**: In Progress

[Spec 0034](../0034-today-gaps-upcoming/index.md) changes AC-9 and AC-10: the readiness board's red rows and a missing annual plan are rows in Neste, the band's link speaks only of the yellow gaps, and Senere looks 90 days ahead with the plan's months and dates and the dated gaps.

## Summary

Before the first school uses Grønt Lys, every page moves to one new look called Sanntid. It is light and calm, with a green main colour, square rows that run edge to edge, a countdown on each row, a status band at the top of I dag, and a case's steps drawn as a route line. The menu is regrouped: one I dag, one Saker list for every kind of case, one Meld entry, a tab bar chosen per role, and on desktop a list with the open record beside it. It lands in four pull requests, each showing the new look working on real pages, and replaces the 2026-10 handoff and the look from [spec 0005](../0005-design-system-ui-foundation/index.md) (whose behaviour rules all stay).

## Structure

- [0032-tokens.md](0032-tokens.md): every token value, light and dark, mapped onto today's `--c-*` names. Supports AC-1 to AC-3 and AC-20.
- [rationale.md](rationale.md): context, options weighed, why, and the prototype history and user feedback the look rests on.
- [verify.md](verify.md): how to check each milestone.
- The visual target: [docs/design/sanntid/prototype.html](../../design/sanntid/prototype.html) (prototype v9; open it in a browser; "Vis som" switches role, "Eksempel" the status band, "Hovedfarge" should stay on Grønn). Where the prototype and this spec differ, this spec wins.

## Requirements

**User stories**:
- As a faglig leder in the car between lessons, I want one glance at I dag to tell me whether the school is in order and what is due next, so that I act on the right thing first.
- As any member, I want one Saker list with every case I may see, narrowed by kind, so that I never have to guess which of five lists holds a case.
- As a teacher or office worker, I want one Meld button that asks what happened and then one or two questions, so that reporting takes under a minute on a phone.
- As a faglig leder at a desk, I want the list and the open record side by side, so that I can work through cases without losing my place.
- As anyone, I want every page to look and behave as one system in light and dark, so that I trust it.

**Acceptance criteria**:

*Foundation*
- **AC-1** (tokens): `tokens.css` holds exactly the roles and values in [0032-tokens.md](0032-tokens.md), light and dark, and nothing of the retired set. Every text, control, icon and focus pair it adds is in `contrast-pairs.ts` and passes (4.5 to 1 text, 3 to 1 controls, icons, focus). The existing guards stay green: `no-literals.test.ts`, `tokens.test.ts` (both dark blocks equal), `contrast.test.ts`, `design-md.test.ts`, `no-text.test.ts`, and the Oxlint `shadcn/*` rules.
- **AC-2** (type): Figtree variable is self hosted through `@fontsource-variable/figtree`; Public Sans and its package are gone. Only the seven sizes and the label style of the tokens file appear. Counts and countdowns use tabular figures. Every request on every tested route still goes to the app's own origin (spec 0005 AC-2).
- **AC-3** (colour rules): red, amber and green fills appear only for status; kind badges use only the kind tokens; `--c-primary` marks actions and the current place only; in dark mode no surface token carries green. A status always shows an icon and a word.
- **AC-4** (brand mark): `BrandMark` in `packages/ui` draws option A "Én linse": a 32px tile in `--c-mark-tile` with radius `--r-mark` and one lit lens in `--c-lens` with its glow. It is decorative (the wordmark carries the name). `favicon.svg`, `social-card.png` and the email header are made from it.

*Shell*
- **AC-5** (header): every signed in page has one `header` band in `--c-head` with a hairline under it: the mark, the wordmark "Grønt Lys" (`--fs-lg`, 700), a muted line "<school name> · <role>", and on the right the account button (the member's initials in a round avatar inside the 44px button). It opens a menu with the person's name and role (the role word from the `role_<MemberRole>` messages), Konto, Tema (Lys, Mørk, System, as three pressed buttons), Bytt skole (only with more than one school, the count from `mySchools`), Meld fra om et problem (the [spec 0031](../0031-report-a-problem/index.md) dialog, so it stays reachable outside a school, on Konto and admin pages) and Logg ut. Escape or a click outside closes it and focus returns to the button. The theme cookie and its behaviour from spec 0005 AC-3 are unchanged. A page under an open school that is missing or not for the viewer's role keeps this shell (header, sidebar, tab bar) and says "Fant ikke siden" with a link "Til I dag" (`SchoolNotFound`, the school layout's `notFoundComponent`), so it never reads as signed out; a school that did not open (unknown, not a member) keeps the plain not found page of spec 0027 AC-11 (polish of 2026-10-23).
- **AC-6** (grouped navigation): `nav.ts` holds the grouped list, each item with the roles that see it and only routes that exist: top (I dag with its count, Saker), "Plan og folk" (Årsplan, shown as "Min plan" to teacher and deputy lead; Lærere; Møter; Personer; Mitt kort), "Skolen" (Skoleinformasjon, Logg), "Konto" (Innstillinger, and Meld fra om et problem, which opens the spec 0031 dialog and is the one entry exempt from the route rule). Each role sees only its items: faglig leder all but Mitt kort; deputy lead I dag, Saker, Min plan, Møter, Mitt kort; teacher I dag, Saker, Min plan, Møter, Mitt kort; office I dag, Saker, Møter. A group with no item for the role is hidden, and a group left with one item for the role joins the top group (`navFor`: office's Møter sits under Saker with no "Plan og folk" label), since a label over one entry names a group that is not there (polish of 2026-10-23).
- **AC-7** (desktop sidebar, from 1024px): a 240px sidebar with the Meld button on top, then the groups with their 13px capital labels, "Konto" at the bottom. The current item has bold text in `--c-primary` and a 1.5px inset outline in `--c-primary` at the control radius; no fill and no bar on its edge. The collapsible sidebar of spec 0005 goes.
- **AC-8** (phone tab bar, below 1024px): five tabs chosen by role. Faglig leder: I dag, Saker, Meld, Årsplan, Meny. Deputy lead: I dag, Saker, Meld, Min plan, Meny. Teacher: I dag, Saker, Meld, Mitt kort, Meny. Office: I dag, Saker, Meld, Møter, Meny. Meld is a 48px round button in `--c-meld` that rises out of the bar with a 4px ring in the bar colour and `--sh-raised`; its label sits under it. The current tab has bold text and a 3px line above it in `--c-primary`. The bar uses `--sh-bar`. Meny is a page listing the role's groups as rows, plus Konto; it does not repeat I dag and Saker.

*I dag*
- **AC-9** (status band): `/s/<slug>/i-dag` opens with a band running edge to edge. Three counts, each counted once: **overdue** = I dag items whose row countdown reads late (`itemCountdown`: badge `overdue`, never `backfill`, spec 0021 AC-5, and never a held hospitering, whose row shows its date; usertest 2026-10-24) plus the leader's overdue plan lines; **soon** = items whose badge is `due` (its `days` is already 7 or less); **waiting** = the rest of Neste (groups kontroll, referat, skriv, venter, and plan executions to confirm). The state is the worst of: overdue above 0, or a red readiness row, gives Forfalt (danger); soon above 0, or a yellow readiness row, gives Snart frist (warning); else I orden (ok). The band shows the state's icon and its word in capitals, one lead sentence (`--fs-xl`), and a counts line of the counts above 0 only: "Forfalt n · Snart frist n · Andre n", where the third reads "Venter på deg n" when it stands alone (no overdue and no soon), so it then matches the Neste heading. A band that is Forfalt or Snart frist from readiness alone (every item count 0) has no counts line. When readiness has rows, a link under it in the board's own words ("n må fikses og m bør sjekkes hos lærere og klasser", n and m from `todayStatus`'s `gapsRed` and `gapsYellow`, a part at 0 left out; to Lærere, Klasser) leads to the fix. Readiness counts only for roles that get `readinessSummary` today; other roles' bands come from their own items. If `readinessSummary` fails, the band uses the items alone (never Forfalt from an error). Text inside the band keeps the page gutter from the fill's edges.
- **AC-10** (Neste and Senere): "Neste" lists the inbox items in the groups forfalt, snart, kontroll, referat, skriv and venter, plus one `PLAN` row per overdue plan line (leader) or per plan execution to confirm (teacher, deputy lead), replacing the Innboks plan line of [spec 0025](../0025-annual-plan/index.md) AC-15 and linking to Årsplan; most urgent first, with the heading count "n venter på deg". "Senere" is a fold, closed on load, holding the items in the groups planlagt and invitert that are dated within the next 30 Oslo days or have no date (undated last); its summary says how many, and when items lie further out, "n til, se Saker". With nothing in Neste the list says "Ingenting venter på deg nå." The count beside I dag in the nav is the length of Neste: `countInboxCases` gains the same group and date rule as `splitToday` (as `picked()` mirrors `picksCase` today), and a test holds the two equal.

*Lists and rows*
- **AC-11** (one row pattern): every list (I dag, Saker, Møter, Lærere, Personer, Logg, admin Skoler, the Meld chooser, Meny) is built from `ListRow`: a leading slot (kind badge or avatar), a title on one line (two below 768px, the user's call after the M1 audit), a muted second line, a trailing slot (countdown, status, chevron or one button), at least 72px high, hairlines between rows, edge to edge on a phone. A row that opens something is one link whose accessible name holds the reference, title, second line and countdown text. The Klasser and Godkjenninger matrices stay a `Table`, restyled square with hairlines, stacked on a phone as today.
- **AC-12** (kind badge): `KindBadge` shows the kind's code and number with a space ("TEA 3", "AVV 4"; a non case item shows its code alone, "PLAN"), 4px radius, white on the kind colour, hidden from screen readers. Everywhere else (URL, facts, timeline, emails, the row's accessible name) the reference keeps its stored form "TEA-3". The reference parser also accepts a space, so `/saker/TEA%203` resolves too; the `/sak/$reference` redirect passes the reference through untouched.
- **AC-13** (countdown): `Countdown` renders a due date by these rules, counted in Oslo days with `daysLeft`: overdue reads "frist" over "N dag over" or "N dager over" in danger; 0 reads "i dag"; 1 reads "i morgen"; 2 to 13 reads "om" over the number (`--fs-2xl`) and "dager"; 14 and more reads the short date ("14. nov."); no date reads "ingen frist" muted; a closed case reads "lukket" and a cancelled one "avbrutt", both muted; a backfilled TEA case past its date reads "etterregistrert" muted, never red. 0 to 7 days takes the warning colour. For a meeting or a hospitering, whose date is when it happens, not a deadline, the prefix is "dato" instead of "frist", an open meeting past its date with no minutes reads "referat mangler" ([spec 0020](../0020-meetings/index.md) `minutesMissing`) in warning, and a held event (a meeting or hospitering in its writing step: `dateKind` `date` and stage `in_progress`) is past its date by design, so it reads "dato" over that date, neutral, never late. The rules apply in this order, first match wins: closed, cancelled, "referat mangler", "ingen frist", held, then the distance (with "etterregistrert" for a backfilled TEA case past its date). Its text alternative is the same words on one line ("frist om 2 dager"). The TEA four day `Segments` is retired; the countdown carries the days.

*Saker*
- **AC-14** (Saker list): `/s/<slug>/saker` lists every case the member may see, of every kind, from the new server function `listSaker` (over the existing `listCases` helper in `@gront-lys/db`). A row of kind chips (Alle, Avvik, TEA-avvik, Tiltak, Hospitering, Møter; a chip is hidden when the role may see no case of that kind) narrows by kind. "Filtrer" opens a sheet with Status (Åpne, Lukket, Alle; Lukket means closed or cancelled, the status chip tells them apart), Ansvarlig (Alle, Meg; Meg means the owner, default Alle for every role) and Klasse (Alle, each offered class, Uten klasse as `_none`); the button reads "Filtrer (n)" with n the filters away from default. All of it lives in search params (`type`, `status`, `owner`, `class`). Order: with Åpne, overdue first, then by due date, those with no date last, then newest (number descending); with Lukket, the latest closed first; with Alle, open by that order, then closed. A line above the list says how many ("50+" once there are more than 50; no exact total is counted) and in what order. The first 50 rows load, then "Vis flere" loads the next 50 and moves focus to the first new row; the cursor `after` holds the sort key, number and id together with the filters, and a cursor from another filter set starts on page one. An empty result says so and offers to reset the filter.
- **AC-15** (Møter): `/s/<slug>/moter` stays its own list in the row pattern, keeping its Kommende and Tidligere tabs (`TabNav`, param `fane`); its filters (category, deltaker, step, Lest av, Referat mangler) move into the same Filtrer sheet, its button on the tab row as it sits beside the chips in Saker (polish of 2026-10-23). Meetings also appear in Saker under the Møter chip. Logg's Person, Område, Fra and Til use the same sheet (spec 0016, AC-4).

*Records and the split view*
- **AC-16** (split view): a case record has one address, `/saker/$reference`, a child route of `/saker`. Rows on I dag and Møter link to it with `?fra=i-dag` or `?fra=moter`; `fra` (default Saker) picks the list drawn beside it on desktop and the back link on a phone, and the list's own search params ride along. From 1024px the list (5fr) and the record (6fr) sit side by side with a hairline between. The list keeps the look of its own page and the record lies under it: the list's edge shades the record (`--sh-pane`, the `pane-under` utility), so opening a row never lifts the list (polish of 2026-10-23). Below 1024px the record replaces the list. The teacher card works the same way under a `laerere/route.tsx` layout: the teacher list sits beside `/laerere/$memberId` (keeping the list's `sok`, `status`, `klasse`, `sorter`), while Klasser and Godkjenninger stay full pages. The open row sinks to the page's ground (`--c-bg`, the level the record sits on) with a 2px inset outline in `--c-primary` and `aria-current`. The two panes fill the screen under the header (`--size-split-h`; they take back the page's own space above and below), so a short list or record never ends the hairline in mid air. With no record open, the right pane shows one quiet line ("Velg en sak for å se den her.", or the teacher variant). A reload keeps both panes. In the split, the list loader serves stale data while it revalidates, so opening a record never waits on the list. The record pane is keyed by reference; while a section is in edit mode, leaving it (another row, another page) asks first through one blocker in the record route. A record that is missing or not visible shows "Fant ikke saken" in the right pane with a link back, the same words for both cases; on a phone it is the normal not found page. After a move that hides the case from the viewer (`visible: false`, today a jump to `/innboks`), the app returns to the list named by `fra`, and the row folds away.
- **AC-17** (record shape): every case record shows, in order: the kind badge, the title as `h1`, a status chip that says where the case stands, never the deadline the facts strip gives (`recordState`, first match wins: Lukket (ok); Avbrutt, or Avlyst for a meeting or hospitering (neutral); Etterregistrering for a backfilled TEA case (neutral); Referat mangler (warning); Til kontroll for a follow up in control (info); Nytt, or Planlagt for a meeting or hospitering (info); else Under behandling, or Gjennomført for a meeting or hospitering (neutral)); a facts strip (Frist with the countdown and the date, Ansvarlig, Steg) as an edge to edge band whose cells keep the gutter from its edges, and which on a phone (below 640px) turns into rows when a word is too long for its cell ("Trafikklærer", "Organisasjonsnummer"), rather than breaking the word: the first fact alone on the first row, the rest under it (`stacksOnPhone`, polish of 2026-10-23); the route line; the one primary action, which is today's choice in `case-page.tsx` (`offered.moves[0]`, unless `offered.sendToControl`), except while that move needs a section saved in this step first, with no reason it could close without it (core's `moveNeeds`: `missingSection`, and no `reasonForSection` as a hospitering's joint closing has), and that section is on the page for the viewer: then the primary action writes it ("Skriv vurderingen", "Skriv konklusjonen", from `sectionRequiredLabels`), opening the section's fold and form with focus in its first field (or on the fold when it shows no form, `writeSection`), the move waits among the secondary buttons, and that section comes first among the kind's folds, under the description; a section the viewer cannot see leaves the move as the primary action; shown as a sticky action bar above the tab bar on a phone and inline under the route line on desktop, with the other moves in a row of secondary buttons under it; the description where the kind has one, and Fremdrift on a follow up; then the kind's sections as folds, the one for the current step open and empty ones hidden; then Historikk, folded, last. Every action, section, permission and conflict rule of the case kinds stays as it is. The teacher card follows the same shape (head, facts strip, folds).
- **AC-18** (route line): `RouteLine` draws the kind's own steps from the case registry in order, labelled with the existing step names, the current step marked and `aria-current="step"`; a move back ("Send tilbake") moves the mark back; "Avbrutt" is a status chip, not a stop. The first stop's left edge sits on the content's left edge and the last stop's right edge on its right edge; the stops in between are spread evenly. When the step changes, the line advances in `--motion-slow`. Up to six stops fit at 390px.

*Meld and forms*
- **AC-19** (Meld): `/s/<slug>/meld` asks "Hva har skjedd?" and lists, as rows, the kinds the member may create today: Noe gikk galt (avvik), Feil i TSK (TEA-avvik), Et tiltak, Hospitering, Et møte. Each opens its form at `/meld/avvik`, `/meld/tea`, `/meld/tiltak`, `/meld/hospitering` or `/meld/mote`. After a save the page stays on the form's address and a receipt band shows the new case's kind badge, one sentence and three links (Åpne saken to `/saker/$reference` first, then Se Saker and Meld noe annet); focus moves to the heading and the form's id renews, as today. The `fra`, `vedtak` and `laerer` params that prefill a form today keep working on the new addresses. The server functions and validation of each form are unchanged.
- **AC-20** (form rule and focus): in every create form, a field the server requires is always visible and every optional field sits behind one "Flere detaljer" fold, which opens by itself when one of its fields has a value or an error. Fields sit 24px apart. The focus ring (3px `--c-focus`, 2px offset, drawn with `outline`) follows the element's own radius: no rule changes the radius on focus. Inputs, selects and buttons are `--control-h` high.

*Look and states*
- **AC-21** (elevation and motion): rows, panels and bands are flat with hairlines; the tab bar, the sticky action bar, the Meld button and a pressed row are raised; menus, sheets, dialogs and toasts use the overlay shadow; a record beside its list is shaded by the list's edge (`--sh-pane`, AC-16). A fold (`Fold`, `Disclosure`, a record's `SectionFold`, `FieldMore`) opens and closes in `--motion-base`, its body growing and fading in (`fold-details` on a native `details`; `fold-body` on a body hidden by its button, only once the button is used, so a body open on load does not grow in), and menus fade and scale in (polish of 2026-10-23). A row that leaves a list after an action folds away in `--motion-slow`: the list keeps the removed row in local state for that long after `router.invalidate()` before it drops. All motion stops under reduced motion.
- **AC-22** (loading): when a route or a record takes more than 300ms, three skeleton rows shaped like real rows (or the record head and facts strip in the right pane) show until it arrives; a faster load shows nothing. Skeletons say "Laster" once and do not move under reduced motion.
- **AC-23** (old addresses): each old route keeps only a `beforeLoad` that redirects, on the server on first load, mapping its search params: `/innboks` and the school root to `/i-dag`; `/avvik`, `/tea-avvik`, `/tiltak`, `/hospitering` to `/saker?type=avv|tea|til|hos`; `/sak/$reference` to `/saker/$reference`; `/meld-avvik` to `/meld/avvik`; `/tea-avvik/ny`, `/tiltak/ny`, `/hospitering/ny`, `/moter/ny` to `/meld/tea|tiltak|hospitering|mote` keeping `fra`, `vedtak` and `laerer`. Search params map as: status `new`, `in_progress`, `for_control` to `open`; `closed`, `cancelled` to `closed`; `all` to `all`; `involving=meg`, `ansvarlig=meg`, `kontroll=meg` to `owner=me`; `klasse` to `class` (`_none` kept); `fane=tidligere` to `status=closed`. The other old filters (avvik severity and category; tiltak frist and category; hospitering fane, lærer and category; TEA category, lærer and oppdaget dates) are dropped. Nothing in `nav.ts`, the emails or the code links to an old address.
- **AC-24** (every surface): sign in, invite, password and two step pages, Konto, admin, and the public pages (landing, personvern, vilkår, databehandleravtale) use the same tokens and components. Public pages have the header band with the mark and no tab bar. In the text column outside a school, narrower than the page (`data-framed` on `PageFrame`), the edge to edge parts (panel, section block, rows, fold, empty state, receipt, facts strip, a phone table) cannot reach the screen's edges, so they close their sides with the same hairline (the `framed` variant); a part inside another one (`data-edge`: a section block, a panel, a fold) leaves its sides to that one, and a list that ends a section block runs to the block's foot, with no empty strip under its last row (polish of 2026-10-23).
- **AC-25** (emails): every React Email template keeps its texts and gets the new layout: a band in the header colour with the mark and "Grønt Lys", a white body on the page ground, one button in the primary colour, Figtree with a system font fallback, light only. Colours come from the UI tokens through `pnpm email:colors`.

*Proof and docs*
- **AC-26** (the four named checks): Playwright asserts on every route in `routes.ts`: (1) the header holds the brand mark and the wordmark; (2) in every filled band (status band, facts strip, receipt) each text box sits at least the gutter inside the band's left and right edges; (3) the route line's first stop starts on the content's left edge and its last stop ends on the right edge, within 1px; (4) a focused input, select and button keep their own border radius, and consecutive fields are at least 24px apart.
- **AC-27** (accessibility holds): spec 0005's checks still pass on every route at 390px and 1280px, light and dark: axe with no WCAG 2.0 or 2.1 A or AA violation, no sideways scroll at 390px and 320px, the text spacing check, forced colors, keyboard use, focus to `main` on a route change.
- **AC-28** (docs): `design.md` describes the Sanntid system (voice, colour rules, type, space, shape, elevation, motion, every component with when, states and keyboard, the shell, the row pattern, the record shape) and repeats no value; the handoff README says it is superseded by this spec (its copy, screen inventory and GDPR rules still hold, its look does not); `docs/design/screens.md` lists the new routes; `/styleguide` shows every new and changed component in every state.

## Decision

**Chosen option**: Option 1: rework in place to the Sanntid direction, with a green main colour, one new token set, a regrouped shell, and four end to end milestones (details and the options weighed in [rationale.md](rationale.md)).

Build every page on the tokens of [0032-tokens.md](0032-tokens.md) and the components below, regroup the navigation per role, merge the five case lists into one Saker list on one new query, and land it in four pull requests that each show the look working on real pages. Production is not promoted until M4 merges.

**Implementation skills**: `shadcn` (user level, `~/.agents/skills/shadcn/`) · `tanstack-router` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-router/`) · `tanstack-start` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-start/`) · `react-email` (`resend/react-email`, `.claude/skills/react-email/`) · `vitest` (`antfu/skills`, `.claude/skills/vitest/`)

Calls made in this spec (each with its runner up):
- **Green main colour** `#007450` (runner up: navy ink, which kept green free for status; the user chose green after comparing both in the prototype). Status green stays a different, yellower shade and is always paired with an icon and a word.
- **Focus stays blue** (runner up: a dark green ring): a ring the same hue as a green button would vanish against it.
- **ToggleChip pressed** = filled `--c-primary` with weight 600 and `aria-pressed` (runner up: the old check icon plus tint): fill against outline is a shape and contrast difference, not colour alone, and matches the prototype.
- **Status chips** replace `Badge`: square (4px), icon plus word on the tone's fill (runner up: keep the round Badge).
- **The Filtrer sheet** is a bottom anchored `Drawer` variant on Base UI Dialog, a centred dialog from 1024px (runner up: a popover, which traps no focus on a phone).
- **Avatar stays round** (the user's choice): 28px in rows, 36px inside the 44px account button, 48px on a person's card; outlined in `--c-text` with initials, as an inset ring (a 1.5px border snaps to whole pixels and draws an uneven circle; polish of 2026-10-23).
- **Router pending**: `defaultPendingMs` 300 and `defaultPendingMinMs` 300, so skeletons never flash.
- **The collapsible desktop sidebar goes** (runner up: keep it): at 240px with three short groups there is little to gain, and it adds a stored state and a tooltip mode to every nav item.
- **Cursor for "Vis flere"**: the last row's sort key, number and id plus the filters, encoded as one opaque search param `after`; stable under inserts, and ignored when the filters changed.
- **One record address** `/saker/$reference?fra=` (the user's choice after the cross check; runner up: a nested record route under each list): one canonical link for emails, one not found pane, half the route code.

## Feature design

**Data model**: no schema change. `case_file` already holds every kind on one spine ([spec 0003](../0003-case-model/index.md)); visibility is the database's `app_case_visible` ([spec 0004](../0004-permission-model/index.md)). `listSaker` may need one index for its sort; add it in M2 only if `EXPLAIN` on the seeded demo school shows a sequential scan on more than a few hundred rows.

**Navigation model** (`apps/web/src/features/shell/nav.ts`): `navGroups: readonly { label: () => string, items: readonly NavItem[] }[]` and `tabsFor(role): readonly TabItem[]` (five per role, AC-8), both typed against the route tree, both holding only routes that exist.

**Components** (`packages/ui`, one file each, no text of their own):

| Component | Status | Contract |
|---|---|---|
| `BrandMark` | new | AC-4. Size prop (`header` 32, `favicon`), decorative |
| `ListRow` | new | AC-11. `href` or `onClick` or static; slots `lead`, `title`, `meta`, `trail`; `selected`; `label` (accessible name) |
| `KindBadge` | new | AC-12. `kind` (avv, tea, til, hos, mot, plan), `code` |
| `Countdown` | new | AC-13. Takes the computed view (`tone`, `prefix`, `value`, `unit`, `text`); the words come from the caller |
| `StatusBand` | new | AC-9. `tone`, `stateLabel`, `lead`, `counts` (node), `action` (node) |
| `RouteLine` | new | AC-18. `steps: { key, label }[]`, `current` |
| `FactsStrip` | new | AC-17. Two or three `{ label, value, sub?, tone? }` cells |
| `Fold` | new | Summary (title, meta), `defaultOpen`; native `details` |
| `Panel` | new, replaces `Card` | Square group with hairlines and an optional label heading; may set `gap-*` and `max-w-*` |
| `ActionBar` | new | AC-17. Sticky above the tab bar below 1024px, renders inline from 1024px |
| `PaneHint` | new | AC-16. One muted line, centred in the pane |
| `Button` | changed | Variants `primary`, `secondary`, `ghost`, `danger`, `meld` (round 48px); `--control-h` |
| `ToggleChip` | changed | Square, pressed filled (see Decision) |
| `Badge` | changed | Becomes the square status chip |
| `Field`, `Input`, `Textarea`, `Select` | changed | AC-20 spacing and heights; new `FieldMore` fold for optional fields |
| `Section` | changed | Hairline block, title as label, "Rediger" as a text button on the title line; same contract |
| `Drawer` | changed | `side="bottom"` sheet variant (Filtrer) |
| `Table`, `Timeline`, `Toast`, `Dialog`, `Menu`, `Tabs`, `TabNav`, `Avatar`, `Skeleton`, `EmptyState`, `InlineStatus`, `Callout`, `DescriptionList`, `Tooltip`, `Checkbox`, `RadioGroup`, `Switch` | restyled | Same API and behaviour, new tokens and shapes; `Skeleton` gains a row shape; `TableCell` gains `stack` (the value on its own line under the label on a phone) and `TableHeaderCell` `nowrap` (a short column name on one line), both polish of 2026-10-23 |
| `Card`, `StatTile`, `IconTile`, `Segments` | retired | Deleted in M4 once no page imports them; `ProgressBar` stays (restyled) for the årsplan |

**API surface** (server functions; all GET reads use `schoolInput` and `schoolHandler`):

| Function | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `listSaker` (new, `features/cases/server.ts`, over the db helper `listCases`) | GET | `schoolSlug`; `type?`: avv, tea, til, hos, mot; `status`: open, closed, all (default open); `owner`: all, me (default all); `class?`: a code or `_none`; `after?`: cursor (sort key, number, id and the filters it was made for) | `rows: { reference, kind, title, stepKey, stage, dueOn?, closedOn?, backfill, ownerName?, classCode? }[]` (max 50), `nextAfter?` (present when more rows exist) | member of the school; rows filtered by `app_case_visible` | 404 school unknown or not a member; 400 bad input; a cursor for another filter set is ignored (page one) |
| `myInbox` | GET | unchanged | unchanged (items with group, badge, reason), plus the plan lines today shown as the Innboks plan summary | unchanged | unchanged |
| `myInboxCount` (`countInboxCases`) | GET | unchanged | the length of Neste: the SQL gains the group and date rule of `splitToday`, held equal by a test | unchanged | unchanged |
| `readinessSummary` | GET | unchanged | `{ red, yellow }` for the roles that have it | unchanged | unchanged |
| `caseByReference` | GET | accepts "TEA 3" as well as "TEA-3" | unchanged | unchanged | not found and not visible answer the same |
| The five create functions, `moveCase`, sections, meetings, hospitering, plan, teachers | unchanged | | | | |

Pure functions in `packages/core` (no I/O, `now` passed in):
- `todayStatus({ neste, readiness: { red, yellow } | undefined, now })` → `{ tone, overdue, soon, waiting, gapsRed, gapsYellow }` with the counting rules of AC-9 (`readiness` undefined when the role has none or it failed); the app turns it into the lead sentence with Paraglide messages.
- `splitToday(items, planLines, now)` → `{ neste, senere, laterCount }` (AC-10).
- `countdownView({ dueOn, stage, backfill, minutesMissing, held }, now)` → `{ tone, kind: 'over' | 'today' | 'tomorrow' | 'days' | 'date' | 'none' | 'closed' | 'cancelled' | 'backfill' | 'minutes_missing', days?, date? }` (AC-13); a kind's `dateKind` comes from the registry (meeting and hospitering are `date`) and sets only the prefix, so the caller passes `held` (`heldEvent(type, stage)` in `case-row.tsx`).
- `caseUrgencyKey(c, status, now)` for the Saker sort and the cursor (AC-14).
- `parseReference` accepts a space (AC-12).

**Value sourcing**:

| Action | Value produced or displayed | Source |
|---|---|---|
| Status band | state, counts | `todayStatus` over `myInbox` items (their `badge.kind` and `days`) and `readinessSummary` (red, yellow); `now` from the request |
| Status band | lead sentence | Paraglide messages chosen by `todayStatus` fields (numbers as words up to six) |
| Status band | readiness link | `readinessSummary` count; target Lærere, Klasser (spec 0022) |
| Neste, Senere | rows and their order | `splitToday` over `myInbox` groups (spec 0007); 30 day window from `dueOn` and `now` |
| Neste | `PLAN` rows | the plan lines `myInbox` already carries for the Innboks plan summary (spec 0025 AC-15): overdue lines (leader), executions to confirm (teacher, deputy lead) |
| Nav count | number beside I dag | `countInboxCases` with the `splitToday` rule, held equal to the page by a test |
| Record | the primary action and the secondary moves | `offered.moves[0]` unless `offered.sendToControl` (as `case-page.tsx` picks today), or writing its `missingSection` when it may not skip it (the task's words from `sectionRequiredLabels`); the other `offered.moves` |
| Record | status chip | `recordState` from the case's type, stage and step, `teaBackfill` and `minutesMissing`; never its due date |
| Record | back link and the list beside it | the `fra` search param (i-dag, moter; default saker) |
| Any row | kind badge code | the case type's `prefix` in the registry plus the number from `reference` |
| Any row | second line | inbox: the existing `InboxReason` message, a case in work named by its step's task where it has one (`handling` carries `step`); Saker: the current step's label · owner name; closed: "Lukket" and `closedOn` |
| Any row | countdown | `countdownView(dueOn, stage, held, now)`, Oslo days through `daysLeft` |
| Saker | rows, next cursor | `listSaker` over the `listCases` helper on `case_file`, through `app_case_visible` |
| Saker | Ansvarlig "Meg" | the session's `memberId` (owner) |
| Saker | Klasse options | the school's offered classes (spec 0011) |
| Saker | which kind chips show | the kinds the role may see (the same rule the old list routes used for their nav entries) |
| Record | route stops and labels | the kind's `steps` in the case registry, their existing step messages; current from the case's `step` |
| Record | facts | `dueOn`, owner name, step label from `caseByReference` |
| Header | school name, role | the shell's `ShellSchool`; the role word from the `role_<MemberRole>` messages |
| Header | Bytt skole shown | the member's school count from `mySchools` |
| Account button | initials | `initialsOf(name)` |
| Tab bar, sidebar, Meny | items | `tabsFor(role)` and `navGroups` filtered by the session role |
| Meld chooser | which kinds | the existing create permission per kind (`can` in `packages/core/access`) |
| Pane hint | text | Paraglide message per list |
| Theme menu | current theme | the `theme` cookie (spec 0005) |

**Key invariants**:
- No colour, size, radius, shadow or duration literal outside `tokens.css`.
- No text in `packages/ui`.
- A status is never told by colour alone; a kind colour never stands for a status.
- One rule per number: the band, the I dag count and Neste come from the same functions, so no two places disagree.
- Old addresses only redirect; nothing renders on them.
- The nav lists only routes that exist; `/styleguide` stays dev only.

**Security model**: no new data, no new permission. `listSaker` reads only through `app_case_visible` and the `schoolHandler` permission check, so a member sees in Saker exactly what the five old lists showed them; an integration test asserts, per role, that the set of references equals the union of the five old list actions before those are deleted. A missing and a hidden record give the same answer. The pane hint opens nothing, so no read is logged that the member did not ask for; opening a record logs its read as today ([spec 0016](../0016-audit-log/index.md)). Avatars show initials only. No student names anywhere new. No third party request: the font is self hosted; the strict CSP is unchanged.

**Configuration required**: none. One dependency swap: `@fontsource-variable/figtree` in, `@fontsource-variable/public-sans` out.

**Critical test scenarios**:
- Happy path: a leader opens I dag (band Snart frist, three in Neste), opens TEA-3 beside the list on desktop, marks it corrected, then controlled; the route advances, the case closes, its row folds out of Neste and the band turns I orden. Verifies **AC-9**, **AC-10**, **AC-16**, **AC-17**, **AC-18**, **AC-21**.
- Saker: the TEA chip plus Ansvarlig "Meg" plus Lukket shows only the leader's closed and cancelled TEA cases, latest closed first; the URL holds all three; a reload keeps them; "Vis flere" after 50 rows focuses row 51. Verifies **AC-14**.
- Parity: for each role in the demo seed, the references in Saker (status Alle) equal the union of the five old lists. Verifies **AC-14**.
- Failure: opening `/saker/AVV-99` (missing) and a case the teacher may not see give the same pane message, and the list stays. Verifies **AC-16**.
- Unsaved edit: with a section in edit mode, clicking another row asks before leaving. Verifies **AC-16**.
- Band: an undated case in handling shows in Senere; a backfilled TEA case never counts as Forfalt; the nav count equals the rows in Neste. Verifies **AC-9**, **AC-10**, **AC-13**.
- Auth: an office member sees no Hospitering chip and no hospitering case in Saker, and `/hospitering` redirects to a Saker list that shows none. Verifies **AC-14**, **AC-23**.
- Countdown: due dates at -3, 0, 1, 5, 13, 14 days and none render as the rules say, in both themes. Verifies **AC-13**.
- Old links: `/s/x/avvik?status=cancelled` lands on `/s/x/saker?type=avv&status=closed`; `/s/x/tiltak/ny?fra=AVV-4` lands on `/s/x/meld/tiltak?fra=AVV-4` with the link prefilled. Verifies **AC-23**, **AC-19**.
- The four named checks and axe on every route. Verifies **AC-26**, **AC-27**.

## Build plan

Tracer Bullet: each milestone is one pull request that shows the new look working end to end on real pages. Nothing else touches `packages/ui`, the shell or `design.md` while a milestone is open. Each milestone ends with `/impeccable audit`, `critique` and `polish` (never `/impeccable document`), `pnpm lint`, `pnpm test` and `pnpm e2e`.

**M1: tokens, shell and I dag** (the thin thread)
1. Swap the font package and rewrite `tokens.css`, the `@theme` mapping in `base.css` and `contrast-pairs.ts` to [0032-tokens.md](0032-tokens.md); retire the dropped tokens; update the token tests, satisfies **AC-1**, **AC-2**, **AC-3**.
2. Add `BrandMark`; make `favicon.svg` and `social-card.png` from it, satisfies **AC-4**.
3. Add `ListRow`, `KindBadge`, `Countdown`, `StatusBand`, `Fold`, `Panel`, `PaneHint`; restyle `Button` (with `meld`), `Avatar`, `Badge`, `Skeleton`, `Menu`, `Toast`; each in `/styleguide` in every state, satisfies **AC-11**, **AC-12**, **AC-13**, **AC-21**, **AC-28**.
4. Core: `todayStatus`, `splitToday`, `countdownView` (with `dateKind` per kind in the registry), with unit tests; `countInboxCases` gains the `splitToday` rule with a test holding them equal; `myInbox` carries the plan lines, satisfies **AC-9**, **AC-10**, **AC-13**.
5. Shell: `navGroups` and `tabsFor` in `nav.ts`, the header with the account menu, the grouped sidebar, the tab bar with Meld (linking the current Meld avvik page until M2), the Meny page; drop the sidebar collapse, satisfies **AC-5**, **AC-6**, **AC-7**, **AC-8**.
6. I dag at `/i-dag` with the band, Neste, Senere and the nav count; redirect `/innboks` and the school root; router pending at 300ms with row skeletons, satisfies **AC-9**, **AC-10**, **AC-22**, **AC-23**.
7. The four named checks in Playwright (they run on every route from here on); update `routes.ts`; rewrite the shell, colour, type and row parts of `design.md`, satisfies **AC-26**, **AC-27**, **AC-28**.

**M2: Saker, the record and Meld**
8. `listSaker` with its Vitest integration test (parity per role with the five old lists, sort per status, cursor); `caseUrgencyKey`; `parseReference` with a space, satisfies **AC-12**, **AC-14**.
9. `/saker` with chips, the Filtrer sheet (`Drawer` bottom variant), "Vis flere" and the empty state, satisfies **AC-14**.
10. Split view: `/saker/$reference` as the one record route, `fra` choosing the list beside it, the stale while revalidate list loader, the pane hint, the pane not found, the return to the `fra` list after a hiding move; Møter in the row pattern with its tabs and Filtrer sheet, satisfies **AC-15**, **AC-16**.
11. Record shape for every case kind: `FactsStrip`, `RouteLine`, `ActionBar` with the secondary moves, sections as folds, Historikk last; the unsaved edit blocker in the record route, satisfies **AC-16**, **AC-17**, **AC-18**.
12. `/meld` chooser and `/meld/<kind>` forms with `FieldMore`, the receipt band; restyle `Field`, `Input`, `Textarea`, `Select`, `ToggleChip`, `RadioGroup`, `Checkbox`, `Switch`, `Section`, satisfies **AC-19**, **AC-20**.
13. Redirect the five old list routes, `/sak/$reference`, `/meld-avvik` and the `*/ny` routes with their search params mapped; point emails and in app links at the new addresses, satisfies **AC-23**.
14. Update `design.md` for lists, records and forms, satisfies **AC-28**.

**M3: every other school page**
15. Årsplan (and Min plan), Lærere with Klasser and Godkjenninger (matrices as restyled `Table`, full pages), a `laerere/route.tsx` layout with the teacher card in the record shape at `/laerere/$memberId` beside the list, Mitt kort, Møter, Personer, Skoleinformasjon, Logg, Konto and its two step page, in the row pattern and `Panel`, satisfies **AC-11**, **AC-15**, **AC-16**, **AC-17**, **AC-24**.
16. Restyle `Table`, `Tabs`, `TabNav`, `Timeline`, `Dialog`, `DescriptionList`, `InlineStatus`, `Callout`, `EmptyState`, `Tooltip`, satisfies **AC-21**, **AC-24**.
17. A phone test of M1 to M3 with the faglig leder in training; fold the findings into M4, satisfies **AC-27**.

**M4: the rest, then clean up**
18. Sign in, invite, password, email confirm, velg skole, ingen skole, admin pages and the public pages, satisfies **AC-24**.
19. Email layout for every template; run `pnpm email:colors`; check every template in `pnpm email:preview`, satisfies **AC-25**.
20. Delete `Card`, `StatTile`, `IconTile` and any other retired component once no import is left; delete the sidebar collapse code, satisfies **AC-1**, **AC-11**.
21. Finish `design.md`; mark the handoff README superseded; update `screens.md` and `PRODUCT.md`'s brand line, satisfies **AC-28**.
22. A manual run of `Check` (all tests, e2e, images), then promote, satisfies **AC-27**.

## Migration plan

**Strategy**: replace in place, no feature flag. M1 swaps the tokens, so pages not yet reworked take the new colours and type at once and may look rough on staging until their milestone. No school uses Grønt Lys yet.
**Phases**: M1 to M4 as above, each merged to `main` and deployed to staging; production is not promoted until M4.
**Rollback**: revert the milestone's merge commit; the redirects only exist from M1 (I dag) and M2 (the rest), and reverting removes them together with the new routes.
**Risks**: a hotfix needed in production mid rework would carry the half done look (accept, or cherry pick to `production`); the token swap can break the contrast and literal tests on old pages (fix within M1, never by loosening a test); the record child route and `fra` can change focus behaviour on route change (covered by the spec 0005 focus checks).

## Consequences

**Positive**:
- One look and one row pattern everywhere, settled in tokens and components, so pages change with the system and the `no-restyle` lint holds it.
- One Saker list, one Meld, one I dag: the menu shrinks from 13 flat items to two plus three short groups.
- The first screen answers "is the school in order, and what is next" in one band.

**Negative / tradeoffs**:
- Green as the main colour sits close to the "I orden" green; the build must keep status chips and bands visibly different from buttons, and never drop the icon and word.
- Staging looks mixed for the weeks between M1 and M4, and production waits for all four.
- Many redirect files live on until a cleanup issue removes them.
- The split view adds a `fra` param, a pane state and an unsaved edit blocker, more router code than full pages.
- `listSaker` must match five old lists in what each role sees; the parity test is the guard. Several old filters (severity, category, teacher, dates) are dropped and may be missed.
- The Neste count now needs SQL that mirrors a core function; drift between them is caught only by the equality test.

**Neutral**:
- Spec 0005's behaviour (theme cookie, focus, Section contract, no text in `packages/ui`, styleguide, axe runs) stays in force; only its look and the collapsible sidebar are replaced.
- The handoff stays in the repo as history.

## Follow-up

- A "Klar for tilsyn" view: out of scope here, noted on [#147](https://github.com/shift-primal/gront-lys-app/issues/147).
- Remove the redirect routes: [#202](https://github.com/shift-primal/gront-lys-app/issues/202).
- Search across Saker, now that one list exists: [#138](https://github.com/shift-primal/gront-lys-app/issues/138).

## Rationale

Reasoning, options and evidence: see [rationale.md](rationale.md).
