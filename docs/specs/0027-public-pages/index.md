# 0027. Public pages: a landing page at `/`, privacy, terms and the processing agreement, with only those pages open to search engines

**Date**: 2026-10-20
**Status**: Done

Condensed on 2026-10-21. The full original (requirements, feature design, build plan, consequences, rationale) is at [git 26c9cc3](https://github.com/shift-primal/gront-lys-app/tree/26c9cc3835e19b5d6e78f81f2b44a27a1bdfa08e/docs/specs/0027-public-pages).

## Summary

Everything in Grønt Lys sits behind the login except four public pages: a landing page at `/` that says what the product is and how to get in touch, a privacy page for account data (Grønt Lys is controller), terms of use, and the data processing agreement each school signs (the school is controller, Grønt Lys is processor). Each has its own title, description and social card, and only these can be indexed by search engines: every other page says `noindex`, `robots.txt` names the sitemap, and the sitemap lists the indexable public pages only. Staging and local dev are never indexable. The legal text waits on the lawyer ([#120](https://github.com/shift-primal/gront-lys-app/issues/120)), so the pages carry the structure the law asks for, the facts the code already decides (processors, regions, retention periods, what the log records), and a clearly marked "Mangler" box everywhere legal wording or an unknown fact belongs. While that text is a draft, the three legal pages show a draft notice and stay out of the index and the sitemap. It covers scope #35 ([issue 128](https://github.com/shift-primal/gront-lys-app/issues/128)).

## Legal basis

From the faglig leder agent (2026-10-20), quoting [docs/legal/gdpr.md](../../legal/gdpr.md) and [trafikkopplaeringsforskriften.md](../../legal/trafikkopplaeringsforskriften.md). Law and judgement are kept apart.

- **Privacy notice, GDPR art. 13 (1) and (2)** (law): controller and contact, purposes and legal basis, recipients, transfers to third countries and their guarantees, how long data is kept, the rights (access, rectification, erasure, restriction, objection, portability), the right to complain to a supervisory authority (Datatilsynet, art. 77, pol § 20), whether giving the data is required, and automated decisions. These are `/personvern`'s headings.
- **Processing agreement, art. 28 (3) (a) to (h), (2), (4) and (9)** (law): subject, duration, nature, purpose, types of data and categories of people; documented instructions; confidentiality; security (art. 32); sub processors with written authorisation (general authorisation needs notice of changes so the controller can object), the same duties passed down; help with requests from the people; help with security, breach notice and impact assessments; deletion or return at the end "etter den behandlingsansvarliges valg", unless law requires storage; information and audits. These are `/databehandleravtale`'s headings. The library garbles 28 (3)'s closing sentence; quote it from Lovdata, not the library.
- **Records, art. 30 (1) and (2)** (law): the controller's record (purposes, categories, recipients, transfers, deletion deadlines, security) and the processor's record (each controller, categories of processing, transfers, security). Art. 30 (5)'s exemption realistically does not apply (police certificate dates, ongoing processing; the health certificate date was dropped on 2026-10-21, spec 0023). The record lives in [docs/privacy/records-of-processing.md](../../privacy/records-of-processing.md).
- **Five years** (law plus product choice): tof § 5-5 (4) "Elevfortegnelsen skal oppbevares i fem år uavhengig av om trafikkskolen eller kursarrangøren er avviklet" (and § 5-6 (4) for opplæringskort) covers student records only. For the faglig leder's documentation and teacher records no period is stated, so the pages say "fem år, valgt etter mønster av kravet til elevfortegnelsen", never that the law requires five years for everything.
- **Open for the lawyer (#120)**: researched on 2026-10-21 ([comment on #120](https://github.com/shift-primal/gront-lys-app/issues/120#issuecomment-6314996148)), and PR #178 put the settled answers on the pages: the legal basis for each purpose, sub processor authorisation, the school log, each processor's transfer basis, the purge as the school's instruction, the operator's technical access, the rights, breach notice and venue. Kasper then decided the last points without a lawyer ([decisions](https://github.com/shift-primal/gront-lys-app/issues/120#issuecomment-6327213540), a later read through is [#196](https://github.com/shift-primal/gront-lys-app/issues/196)): five years kept as the default instruction, and liability capped at what the school paid in the last 12 months, with no indirect loss, no cap for intent or gross negligence, and the school keeping its duties under the regulations (contract freedom between businesses within avtaleloven § 36; art. 82 liability to the people can't be capped, only shared under art. 82 (5)). Log reads and account events were cut to one year by Kasper's decision instead ([#194](https://github.com/shift-primal/gront-lys-app/issues/194)). The health certificate date was dropped instead of settled under art. 9 ([#176](https://github.com/shift-primal/gront-lys-app/issues/176)). What is still unknown is a "Mangler" box, never invented wording.

## Acceptance criteria

- **AC-1** (landing): a signed out visit to `/` shows the landing page (status 200): the name, one sentence on what it is, "Logg inn" (to `/logg-inn`), what it covers (deviations and follow ups, TEA deviations, teachers and approvals, meetings and the annual plan, the school log), who it is for, how data is handled (stored in the EU, the school owns its data, links to the three legal pages) and "Ta kontakt" with the operator's email as a `mailto:` link. A signed in visit to `/` still goes to the landing target (spec 0006 AC-5, changed only for signed out visits). Its layout (a tour of the product: each promise beside a still of the part that keeps it, and both ways in) lives in [design.md](../../../design.md#outside-a-school).
- **AC-2** (privacy, `/personvern`): art. 13's headings in order: who is responsible, what is kept about your account, why and on what basis, who processes it (the processor table, AC-5), transfers outside the EEA, how long (the account rows of AC-6), your rights and how to use them (by email to the operator, handled by hand until [#137](https://github.com/shift-primal/gront-lys-app/issues/137)), complaints to Datatilsynet, cookies (session, two factor, remembered browser, theme; no tracking), automated decisions (none), and changes. It says the school, not Grønt Lys, is controller for what the school records about you, and links the agreement.
- **AC-3** (terms, `/vilkar`): what the service is, who the agreement is with (the school), accounts and access (the school's faglig leder decides who gets in, two factor for the leader), the school's data and the agreement, operation and support, what happens when a school stops (closed read only for its last leader, then AC-6's purge), price and termination, changes, and law and venue. Liability is written out (the cap, no indirect loss, intent and gross negligence, the school's duties, art. 82 and force majeure). Operation and support, and price and termination, are written out around the operator's numbers in `features/public/terms.ts` (price per school per month, payment days, notice months, uptime target, support reply days, maintenance notice days); each unset one is a "Mangler" box (venue filled in by #178).
- **AC-4** (processing agreement, `/databehandleravtale`): art. 28 (3)'s headings: parties and roles (the school controller, Grønt Lys processor; the admin area shows the schools and the email addresses invites go to, never names or records inside a school; the operator's technical access to the database and backups is stated, with its rules), subject, nature, purpose and duration, categories of people and of data, documented instructions, confidentiality, security (EU storage, encrypted connections, each school's rows kept apart by the database, two factor for leaders and admins, encrypted backups, logs without personal data), sub processors (AC-5, under a general authorisation with notice), help with requests (by hand until #137), help with security and breaches, deletion at the end (closed read only for the last leader, kept to 31 December of the fifth year by analogy, then automatic pseudonymisation and purge, as the controller's documented instruction under art. 28 (3) (g)), the school log (what it records, why: security and inspection, not monitoring staff, and for how long), information and audits, and duration and changes. It shows its version ("Utkast" until #120) next to the date, the same version the admin records as `dpa_version` (spec 0008).
- **AC-5** (processors): one table, used on `/personvern` and `/databehandleravtale`, with each processor's name and country, what it does, where it stores or processes data, and its transfer basis: Neon (database, Frankfurt, Germany), Railway (servers, EU West, Amsterdam, the Netherlands), Sentry (error reports without personal data, EU, Germany), Mailjet (email, EU), Cloudflare (encrypted backups, EU jurisdiction). The transfer basis is the EU and US Data Privacy Framework, with standard contractual clauses as the fallback (#178). No AWS, no Hetzner.
- **AC-6** (retention): the periods the pages state, the same as the code and the art. 30 record: an account as long as it exists (deleted by hand on request until #137); a sign in session until 7 days without use or sign out; a remembered browser 30 days; account security events with IP and browser 90 days, the event one year; email delivery records (no address or content) 90 days; a queued email with its address until sent, at most 7 days when sending failed; sign in throttling rows with the IP 1 day; a password reset link 1 hour; an invite link valid 7 days and removed 30 days after it expired; the school log 5 years for changes and one year for reads (opening the school, the log or a teacher card; case events follow the case); a person who left the school has their name removed after 31 December of the fifth year after leaving; a closed school is deleted after 31 December of the fifth year after closing; backups 35 days. Neon's restore history is up to 7 days; Mailjet's own retention is a "Mangler" box. `/personvern` also says the Pwned Passwords check sends only the first five characters of a hash of a new password.
- **AC-7** (placeholders): a missing legal text or fact renders a "Mangler" box: an icon, "Mangler:" and what is missing, never colour alone. While `legalText` is `draft`, each legal page opens with "Dette er et utkast. Teksten er ikke juridisk gjennomgått ennå." The operator's name, org number and email live in one file (`features/public/operator.ts`); each one unset renders a "Mangler" box where it is used.
- **AC-8** (search engines): every page sends `<meta name="robots" content="noindex, nofollow">` except an indexable public page in production, which sends `index, follow`. Indexable: `/` once `operator.email` is set (until then it shows a "Mangler" box), the three legal pages only once `legalText` is `final`. `/robots.txt` in production allows everything but `/api/` and names `<APP_URL>/sitemap.xml`; elsewhere it disallows everything. `/sitemap.xml` lists the indexable public pages as absolute URLs on `APP_URL`'s origin, nothing else.
- **AC-9** (metadata): each public page has its own title (`pageHead`), a description of at most 160 characters, a canonical link, Open Graph (`og:title`, `og:description`, `og:url`, `og:type` `website`, `og:site_name`, `og:locale` `nb_NO`, `og:image` with width, height and alt) and `twitter:card` `summary_large_image`. The social card is a 1200 by 630 PNG at `/social-card.png`, and every page gets an SVG favicon.
- **AC-10** (links): `/logg-inn` and every page built on `PageFrame` show a footer with "Personvern", "Vilkår" and "Databehandleravtale". The brand in `PageFrame`'s header links to `/`.
- **AC-11** (404): an unknown path answers 404 with "Fant ikke siden", a link to `/` and `noindex`.
- **AC-12** (quality): the public pages render on the server with no data load beyond the session check on `/`, meet WCAG 2.1 AA (one `h1`, headings in order, the processor table read as a table on a wide screen and as stacked cards at 390px) in light and dark, send the strict CSP of spec 0001 with no refusal, and are in `e2e/routes.ts`.

## Decision

**Chosen option**: four file routes in `apps/web` rendered on the server, a small `features/public` folder that owns the page list, the head builder and the shared legal parts, and the `robots` meta tag as the one switch for indexing.

**Implementation skills**: `tanstack-router` (file routes, `head`, server routes for `robots.txt` and `sitemap.xml`), `tanstack-start`.

**Value sourcing**:

| Value | Source |
|---|---|
| Environment (indexable or not) | the root route's `clientConfig.environment` (`APP_ENV`, spec 0012 AC-9), read from `match.context` in each `head` |
| Absolute URLs (canonical, `og:url`, `og:image`, sitemap) | `APP_URL`'s origin, sent to the browser as `clientConfig.origin` (`appOrigin()`), so server and browser write the same URL |
| Draft or final legal text, the agreement's version | `legalText` and `dpaVersion` in `features/public/pages.ts` |
| Operator's name, org number, contact email | `features/public/operator.ts` (unset until Kasper fills them in) |
| Price, payment, notice, uptime, support and maintenance numbers on `/vilkar` | `features/public/terms.ts` (unset until Kasper fills them in) |
| Retention periods | the constants the code enforces (listed under Where it lives), stated in `nb.json` and the art. 30 record |
| Every word | `nb.json` (`public_*`, `privacy_*`, `terms_*`, `processing_*` for the agreement, since `dpa_*` belongs to the admin area, `legal_*`) |

## Rejected options

- **A separate static site** on its own subdomain: no JavaScript, but a second deploy, a second CSP and design copy, and a sign in link that crosses origins. Not worth it for four pages.
- **Blocking app pages in `robots.txt` instead of `noindex`**: a disallowed page can still be indexed from outside links, and the crawler never reads its `noindex`. Robots rules steer crawling; the meta tag decides indexing.
- **The agreement as a section of the terms**: the school signs it on its own, and `dpa_version` (spec 0008) names it, so it is its own page.
- **JSON-LD**: little gain for a four page site; easy to add later.

## Key invariants

- Indexing has one switch per page: the root route's `head` says `noindex, nofollow`, and only `publicHead` overrides it (TanStack keeps the deepest route's tag per `name`), only when `isIndexable(path, environment, readiness)`. A new app page is never indexable by accident, and the 404 page keeps `noindex`.
- `/` is indexable only once `operator.email` is set; the legal pages only once `legalText` is `final`. Staging and local dev are never indexable.
- Paths are ASCII (`/vilkar`, like `/arsplan`).
- The periods are stated in three places (the code, `nb.json` and the art. 30 record) and kept equal by hand; change all three together.
- Finishing the text is filling `operator.ts` and `terms.ts`, setting `legalUpdatedOn` and `dpaVersion`, and flipping `legalText` to `final`. Production should not launch with the legal pages in draft, and a unit test fails if `legalText` is `final` while any of those facts is unset.
- No migration, no server function, no new env var.

## Gotchas

- The `robots` tag must stay in the root route's `head`, not in `pageHead`, or a page that forgets `pageHead` loses it.
- `og:image` and the canonical link must be absolute and come from `APP_URL`, never the request's host, so a visit on another hostname still names the public origin.
- `robots.txt` disallowing a path does not stop it being indexed from outside links; the `noindex` tag is what keeps app pages out, so never disallow a page whose tag must be read.
- The social card is a static PNG; change the words on it by regenerating the file, not in `nb.json`.

## Where it lives

- `apps/web/src/features/public/` (`pages.ts`, `head.ts`, `operator.ts`, `terms.ts`, `landing-page.tsx`, `legal.tsx`, `privacy-page.tsx`, `terms-page.tsx`, `dpa-page.tsx`, `site-footer.tsx`)
- `apps/web/src/routes/` (`index.tsx`, `personvern.tsx`, `vilkar.tsx`, `databehandleravtale.tsx`, `robots[.]txt.ts`, `sitemap[.]xml.ts`), the root `robots` meta and favicon in `__root.tsx`
- `apps/web/public/` (`social-card.png`, `favicon.svg`)
- `packages/ui/src/components/callout.tsx`; `appOrigin` and `origin` in `apps/web/src/features/shell/client-config.ts`
- The periods of AC-6: `sessionExpiresInSeconds` (`packages/core/src/auth/values.ts`), `trustDeviceMaxAge` (`apps/web/src/features/auth/auth.ts`), `auth_cleanup` (`apps/worker/src/tasks/auth-cleanup.ts`, spec 0006 AC-12, spec 0009 AC-8, spec 0008), `inviteExpiresAt` (`packages/core/src/tenancy/invite.ts`), `prune_audit_log` (spec 0016 AC-9), `retainedUntil` and the `retention` task (spec 0002, spec 0024), the backup bucket's 35 day expiry ([runbook](../../runbooks/backups.md))
- [docs/privacy/records-of-processing.md](../../privacy/records-of-processing.md): the art. 30 record

## Open

- [Fill in the operator details and product numbers on the legal pages](https://github.com/shift-primal/gront-lys-app/issues/258)
- [A lawyer reads the legal pages once schools pay](https://github.com/shift-primal/gront-lys-app/issues/196)
- [Personal data access and deletion](https://github.com/shift-primal/gront-lys-app/issues/137)
