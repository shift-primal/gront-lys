# Product

<!-- impeccable:product-schema 1 -->

One record for the whole repo: `apps/web`, `packages/ui` and `packages/email` share it. Visual rules live in [design.md](design.md), never here.

**Design files (binding):** lowercase `design.md` is the one design authority, and every token value lives in `packages/ui/src/styles/tokens.css`. Never create `DESIGN.md` or `.impeccable/design.json`, and skip `/impeccable document`. A macOS disk ignores case, so `DESIGN.md` would overwrite `design.md`; it would also repeat values from `tokens.css`, which `design.md` must never do, and break the test that checks its token names. A new visual direction goes into a spec and reaches `design.md` and `tokens.css` through `/develop`.

## Platform

web

## Users

- **Faglig leder (primary).** The professional lead every Norwegian driving school must have, legally answerable for the school following the rules (tof § 6-6). They teach too, so they open the tool between lessons, on a phone in the car or at a desk, and need to know at a glance what needs them today. Phones and tablets carry about 95% of use, so every screen is designed and tested at phone and tablet sizes first; the desk is a check. At a small school they are often also the owner.
- **Faglig medansvarlig.** A deputy lead covering one area (MC, AM146 or Traktor), who handles what is delegated to them.
- **Lærer.** A driving teacher who reports deviations and writes their own part of an observation, mostly from a phone.
- **Kontor.** Office staff who file reports and keep records, with no professional decision power.
- **Buyer.** The school owner or daglig leder pays; the faglig leder is the one who has to like using it. Billing is not built yet.
- **Tilsyn (indirect).** Statens vegvesen's inspector never logs in, but what they ask to see shapes every record.

## Product Purpose

A compliance cockpit for the faglig leder, sold as SaaS to many schools. It covers what the law asks of the faglig leder (the yearly guidance and control plan and its documentation, confirmed class authorisations, TEA deviations reported within four days) and the school's own quality routines (hospitering, deviations, follow ups, meetings, fixed routines). Success: the leader knows each morning what needs them, and when Statens vegvesen asks, the school can show what was done, by whom and when.

## Positioning

Schools run this work today on paper, Word and Excel, and some lean on a thin module in their driving school admin system (booking, students, invoicing). Grønt Lys is built only for the faglig leder's duties and is grounded in the law itself ([docs/legal](docs/legal/index.md)). Four ideas hold it together ([domain research](docs/domain-research/index.md#the-product-idea)):

- **One inbox:** every source (gaps, deadlines, new reports, cases waiting on me) in one ranked list, each item with its reason and one next action.
- **One case model:** every kind of case shares one spine and one append only timeline.
- **One compliance status:** whether the school is lawfully set up is computed once, and every gap links to the field that fixes it.
- **Evidence by default:** every step lands in a history that becomes inspection ready evidence.

## Operating Context

- The core jobs are in [workflows.md](docs/domain-research/workflows.md): the morning check, the year's guidance and control, hospitering, handling a reported incident, keeping authorisations and coverage valid.
- Inspection (tilsyn) is the moment of truth: the plan, the guidance and control done, who may teach what, and what happened when something went wrong.
- One person can belong to several schools with one login.
- Domain words stay in Norwegian (faglig leder, hospitering, årsplan, avvik, TEA, tilsyn); see the [glossary](docs/domain-research/index.md#words).

## Capabilities and Constraints

- What is built and what is planned: [docs/scope](docs/scope/index.md). Screens and their routes: [docs/design/screens.md](docs/design/screens.md).
- Bokmål only; every string is a Paraglide message so more languages can come later.
- GDPR by design: students appear only as a pseudonymous elev-ID, never a name; no health data in free text; the school is controller and Grønt Lys is processor; all data stays in the EU.
- No tracking cookies, no cookie banner, no third party scripts, and a strict Content Security Policy.
- Everything is behind the login except the landing page and the privacy, terms and processing agreement pages ([spec 0027](docs/specs/0027-public-pages/index.md)).
- Legal text on the public pages waits on a lawyer ([#120](https://github.com/shift-primal/gront-lys-app/issues/120)); until then the pages show a "Mangler" box where wording or a fact is missing.
- Solo builder, no hard deadline.

## Brand Commitments

- Name: Grønt Lys ("green light"). The mark is one lit green lens on a dark tile (`BrandMark`), beside the wordmark in a pale header band; the main colour is green, accents only, and the status colours are their own, so a status always carries an icon and a word, never colour alone ([spec 0032](docs/specs/0032-ui-rework-sanntid/index.md)). Values and rules live in [design.md](design.md).
- Voice: plain bokmål, short sentences, calm and respectful. Say what the person can do, not what the system is. No role codes, spec ids or internal names in the UI.
- Calm beats clever: a tool opened between lessons. Distinct comes from colour, type and one signature idea, not from effects. No `/impeccable overdrive`; motion and delight stay light.
- One system, not page by page: the look is settled once in tokens, type and components, so pages change with it. The `no-restyle` lint holds each component to its contract.
- Assets on hand: `apps/web/public/favicon.svg` and `apps/web/public/social-card.png`, both made from the mark; the emails draw the mark in markup.

## Evidence on Hand

None yet. No school uses Grønt Lys, and there are no customers, testimonials, quotes, logos or usage numbers. The only data is the demo seed ([spec 0017](docs/specs/0017-demo-seed.md)). Never invent proof; the landing page states what the product does and asks schools to get in touch.

A faglig leder in training, close to the builder, can try design directions on a phone. What they say is real user feedback for decisions, not a quote for the product.

## Product Principles

- **Calm and legally grounded.** Cite the law where a rule comes from it, and keep long legal text behind a "why?" link, not in the form.
- **The leader decides.** Checks warn and explain; they never block an action or change data on their own.
- **Records protect, they don't blame.** A deviation about a teacher or a missed deadline is something the school follows up, not a judgement of the person.
- **Privacy guidance where people type.** Every free text field about people reminds the writer to leave out names of students, health data and criminal matters.
- **One answer, never two.** One inbox, one status, one case spine, so no two screens can disagree.

## Accessibility & Inclusion

WCAG 2.1 AA on every page: full keyboard use, visible focus, labelled controls, a status never told by colour alone, and every page working at 390px wide. Light and dark are both first class.
