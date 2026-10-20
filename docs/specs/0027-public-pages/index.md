# 0027. Public pages: a landing page at `/`, privacy, terms and the processing agreement, with only those pages open to search engines

**Date**: 2026-10-20
**Status**: In Progress

## Summary

Everything in Grønt Lys sits behind the login except four public pages: a landing page at `/` that says what the product is and how to get in touch, a privacy page for account data (Grønt Lys is controller), terms of use, and the data processing agreement each school signs (the school is controller, Grønt Lys is processor). Each has its own title, description and social card, and only these can be indexed by search engines: every other page says `noindex`, `robots.txt` names the sitemap, and the sitemap lists the indexable public pages only. Staging and local dev are never indexable. The legal text waits on the lawyer ([#120](https://github.com/shift-primal/gront-lys-app/issues/120)), so the pages carry the structure the law asks for, the facts the code already decides (processors, regions, retention periods, what the log records), and a clearly marked "Mangler" box everywhere legal wording or an unknown fact belongs. While that text is a draft, the three legal pages show a draft notice and stay out of the index and the sitemap. It covers scope #35 ([issue 128](https://github.com/shift-primal/gront-lys-app/issues/128)).

## Legal basis

From the faglig leder agent (2026-10-20), quoting [docs/legal/gdpr.md](../../legal/gdpr.md) and [trafikkopplaeringsforskriften.md](../../legal/trafikkopplaeringsforskriften.md). Law and judgement are kept apart.

- **Privacy notice, GDPR art. 13 (1) and (2)** (law): controller and contact, purposes and legal basis, recipients, transfers to third countries and their guarantees, how long data is kept, the rights (access, rectification, erasure, restriction, objection, portability), the right to complain to a supervisory authority (Datatilsynet, art. 77, pol § 20), whether giving the data is required, and automated decisions. These are `/personvern`'s headings.
- **Processing agreement, art. 28 (3) (a) to (h), (2), (4) and (9)** (law): subject, duration, nature, purpose, types of data and categories of people; documented instructions; confidentiality; security (art. 32); sub processors with written authorisation (general authorisation needs notice of changes so the controller can object), the same duties passed down; help with requests from the people; help with security, breach notice and impact assessments; deletion or return at the end "etter den behandlingsansvarliges valg", unless law requires storage; information and audits. These are `/databehandleravtale`'s headings. The library garbles 28 (3)'s closing sentence; quote it from Lovdata, not the library.
- **Records, art. 30 (1) and (2)** (law): the controller's record (purposes, categories, recipients, transfers, deletion deadlines, security) and the processor's record (each controller, categories of processing, transfers, security). Art. 30 (5)'s exemption realistically does not apply (health certificate and police certificate dates, ongoing processing). The record lives in [docs/privacy/records-of-processing.md](../../privacy/records-of-processing.md).
- **Five years** (law plus product choice): tof § 5-5 (4) "Elevfortegnelsen skal oppbevares i fem år uavhengig av om trafikkskolen eller kursarrangøren er avviklet" (and § 5-6 (4) for opplæringskort) covers student records only. For the faglig leder's documentation and teacher records no period is stated, so the pages say "fem år, valgt etter mønster av kravet til elevfortegnelsen", never that the law requires five years for everything.
- **Open for the lawyer (#120)**: the legal basis for each purpose, the health certificate date under art. 9, whether a general sub processor authorisation with notice is enough, whether the school log is a kontrolltiltak (arbeidsmiljøloven kap. 9, not in the library), each processor's transfer basis, whether the five year purge can stand as the school's art. 28 (3) (g) instruction or the school must be able to choose return, when the operator may use its technical access, which rights apply to each purpose, breach notice times, liability, price and termination. Each is a "Mangler" box, never invented wording.

## Requirements

**User stories**:
- As a faglig leder looking for a tool, I want a page that says what Grønt Lys does and how to get in touch, so that I can ask for access.
- As a school signing up, I want to read the processing agreement and see every processor and where it stores data, so that I can sign it before our data goes in.
- As anyone with an account, I want a privacy page reachable from the sign in page, so that I know what is kept about me and for how long.
- As the operator, I want only the public pages in search results, so that no app page or staging page is indexed.

**Acceptance criteria** (the contract):
- **AC-1** (landing): a signed out visit to `/` shows the landing page (status 200): the name, one sentence on what it is, "Logg inn" (to `/logg-inn`), what it covers (deviations and follow ups, TEA deviations, teachers and approvals, meetings and the annual plan, the school log), who it is for, how data is handled (stored in the EU, the school owns its data, links to the three legal pages) and "Ta kontakt" with the operator's email as a `mailto:` link. A signed in visit to `/` still goes to the landing target (spec 0006 AC-5, changed only for signed out visits).
- **AC-2** (privacy, `/personvern`): art. 13's headings in order: who is responsible, what is kept about your account, why and on what basis, who processes it (the processor table, AC-5), transfers outside the EEA, how long (the account rows of AC-6), your rights and how to use them (by email to the operator, handled by hand until [#137](https://github.com/shift-primal/gront-lys-app/issues/137)), complaints to Datatilsynet, cookies (session, two factor, remembered browser, theme; no tracking), automated decisions (none), and changes. It says the school, not Grønt Lys, is controller for what the school records about you, and links the agreement.
- **AC-3** (terms, `/vilkar`): what the service is, who the agreement is with (the school), accounts and access (the school's faglig leder decides who gets in, two factor for the leader), the school's data and the agreement, operation and support, what happens when a school stops (closed read only for its last leader, then AC-6's purge), price and termination, changes, and law and venue. Price, termination, liability and venue are "Mangler" boxes.
- **AC-4** (processing agreement, `/databehandleravtale`): art. 28 (3)'s headings: parties and roles (the school controller, Grønt Lys processor; the admin area shows the schools and the email addresses invites go to, never names or records inside a school; the operator's technical access to the database and backups is stated, with its rules as a "Mangler" box), subject, nature, purpose and duration, categories of people and of data, documented instructions, confidentiality, security (EU storage, encrypted connections, each school's rows kept apart by the database, two factor for leaders and admins, encrypted backups, logs without personal data), sub processors (AC-5, plus the authorisation question as a "Mangler" box), help with requests (by hand until #137), help with security and breaches, deletion at the end (closed read only for the last leader, kept to 31 December of the fifth year by analogy, then automatic pseudonymisation and purge; that this is the controller's documented instruction under art. 28 (3) (g), and whether the school must be able to choose return instead, is a "Mangler" box), the school log (what it records, why: security and inspection, not monitoring staff, and for how long; the kontrolltiltak question as a "Mangler" box), information and audits, and duration and changes. It shows its version ("Utkast" until #120) next to the date, the same version the admin records as `dpa_version` (spec 0008).
- **AC-5** (processors): one table, used on `/personvern` and `/databehandleravtale`, with each processor's name and country, what it does, where it stores or processes data, and its transfer basis: Neon (database, Frankfurt, Germany), Railway (servers, EU West, Amsterdam, the Netherlands), Sentry (error reports without personal data, EU, Germany), Mailjet (email, EU), Cloudflare (encrypted backups, EU jurisdiction). The transfer basis is a "Mangler" box until #120. No AWS, no Hetzner.
- **AC-6** (retention): the periods the pages state, the same as the code and the art. 30 record: an account as long as it exists (deleted by hand on request until #137); a sign in session until 7 days without use or sign out; a remembered browser 30 days; account security events with IP and browser 90 days, the event 5 years; email delivery records (no address or content) 90 days; a queued email with its address until sent, at most 7 days when sending failed; sign in throttling rows with the IP 1 day; a password reset link 1 hour; an invite link valid 7 days and removed 30 days after it expired; the school log 5 years (case events follow the case); a person who left the school has their name removed after 31 December of the fifth year after leaving; a closed school is deleted after 31 December of the fifth year after closing; backups 35 days. Mailjet's own retention and Neon's restore history are a "Mangler" box. `/personvern` also says the Pwned Passwords check sends only the first five characters of a hash of a new password.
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
| Retention periods | the constants the code enforces (listed under Where it lives), stated in `nb.json` and the art. 30 record |
| Every word | `nb.json` (`public_*`, `privacy_*`, `terms_*`, `dpa_*`, `legal_*`) |

## Feature design

- **Routes**: `routes/index.tsx` (signed in redirects as before; signed out renders `LandingPage`), `routes/personvern.tsx`, `routes/vilkar.tsx`, `routes/databehandleravtale.tsx`, and server routes `routes/robots[.]txt.ts` and `routes/sitemap[.]xml.ts` (`cache-control: public, max-age=3600`).
- **Indexing**: the root route's `head` sends `robots` `noindex, nofollow`. A public route's `head` comes from `publicHead(path, title, description, environment)`, which overrides `robots` (TanStack keeps the deepest route's tag per `name`) only when `isIndexable(path, environment)`. The 404 page sits under the root, so it keeps `noindex`.
- **Pages module** (`features/public/pages.ts`): `publicPages` (path and whether it is legal text), `legalText` (`'draft' | 'final'`), `dpaVersion`, `isIndexable`, `indexablePaths`, `robotsTxt(environment, origin)` and `sitemapXml(origin, paths)`, all pure and unit tested.
- **Legal parts** (`features/public/legal.tsx`): `LegalPage` (frame, header, the date and version line, the draft notice), `LegalSection` (a `section` named by its `h2`, with an id for linking), `Missing` (the "Mangler" box, built on the new `Callout` in `packages/ui`: a fixed note with a label, no live region), `ProcessorTable` (AC-5) and `RetentionList` (AC-6, grouped as account and school).
- **Frame**: `PageFrame` gains the footer (`SiteFooter`) and the brand link; nothing else changes for the pages built on it.
- **Assets**: `apps/web/public/social-card.png` and `apps/web/public/favicon.svg`, served as files by Nitro.
- **No migration, no server function, no new env var.**

## Build plan

1. `features/public/pages.ts` with its tests; the root `robots` meta and `publicHead`; `robots.txt` and `sitemap.xml`, satisfies **AC-8**, **AC-9**.
2. The landing page at `/` for signed out visits, the social card and the favicon, satisfies **AC-1**, **AC-9**.
3. The legal parts and the three legal pages with every "Mangler" box, satisfies **AC-2** to **AC-7**.
4. The footer and brand link in `PageFrame`, the 404 link, satisfies **AC-10**, **AC-11**.
5. The art. 30 record with the same periods; e2e over the public pages, `robots.txt`, the sitemap and the meta tags, and the axe run, satisfies **AC-6**, **AC-12**.

## Consequences

**Positive**:
- A school can read the agreement and the processor list before signing, and the sign in page links privacy and terms.
- Indexing has one switch per page, so a new app page is `noindex` without anyone remembering it.
- Filling in the lawyer's answers is editing messages and flipping `legalText`; the structure and facts are already there.

**Negative / tradeoffs**:
- The legal text lives in `nb.json` like every other string, so long paragraphs sit beside button labels.
- The periods are stated in words in three places (the code, the pages, the record), kept equal by hand and by this spec's AC-6.
- Draft legal pages are public (anyone with the link) but not indexed; production should not launch with them in draft.

**Neutral**:
- `/` now renders a page for signed out visitors instead of redirecting to `/logg-inn`.

## Gotchas

- The `robots` tag must stay in the root route's `head`, not in `pageHead`, or a page that forgets `pageHead` loses it.
- `og:image` and the canonical link must be absolute and come from `APP_URL`, never the request's host, so a visit on another hostname still names the public origin.
- `robots.txt` disallowing a path does not stop it being indexed from outside links; the `noindex` tag is what keeps app pages out, so never disallow a page whose tag must be read.
- The social card is a static PNG; change the words on it by regenerating the file, not in `nb.json`.

## Where it lives

- `apps/web/src/features/public/` (`pages.ts`, `head.ts`, `operator.ts`, `landing-page.tsx`, `legal.tsx`, `privacy-page.tsx`, `terms-page.tsx`, `dpa-page.tsx`, `site-footer.tsx`)
- `apps/web/src/routes/` (`index.tsx`, `personvern.tsx`, `vilkar.tsx`, `databehandleravtale.tsx`, `robots[.]txt.ts`, `sitemap[.]xml.ts`), the root `robots` meta and favicon in `__root.tsx`
- `apps/web/public/` (`social-card.png`, `favicon.svg`)
- `packages/ui/src/components/callout.tsx`; `appOrigin` and `origin` in `apps/web/src/features/shell/client-config.ts`
- The periods of AC-6: `sessionExpiresInSeconds` (`packages/core/src/auth/values.ts`), `trustDeviceMaxAge` (`apps/web/src/features/auth/auth.ts`), `auth_cleanup` (`apps/worker/src/tasks/auth-cleanup.ts`, spec 0006 AC-12, spec 0009 AC-8, spec 0008), `inviteExpiresAt` (`packages/core/src/tenancy/invite.ts`), `prune_audit_log` (spec 0016 AC-9), `retainedUntil` and the `retention` task (spec 0002, spec 0024), the backup bucket's 35 day expiry ([runbook](../../runbooks/backups.md))
- [docs/privacy/records-of-processing.md](../../privacy/records-of-processing.md): the art. 30 record

## Open

- [Ask a lawyer the GDPR questions](https://github.com/shift-primal/gront-lys-app/issues/120)
- [Personal data access and deletion](https://github.com/shift-primal/gront-lys-app/issues/137)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).
