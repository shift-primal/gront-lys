---
target: landing page
total_score: 23
max_score: 36
na_heuristics: 7
p0_count: 0
p1_count: 3
target_identity: "file:/home/kasper/proj/gront-lys-app/apps/web/src/features/public/landing-page.tsx"
target_fingerprint: "sha256:bb7658da6638983ae0db8111276614ce185096af7f679f464c6c18c5df66bfa2"
target_path: /home/kasper/proj/gront-lys-app/apps/web/src/features/public/landing-page.tsx
timestamp: 2026-10-23T19-12-19Z
slug: src-features-public-landing-page-tsx
---
# Critique: landing page (src/features/public/landing-page.tsx)
Method: dual-agent (A: design review · B: detector + browser)

| # | Heuristic | Score | Key issue |
|---|---|---|---|
| 1 | Visibility of system status | 2 | No launch/access status; contact ends in Mangler box in dev |
| 2 | Match system / real world | 3 | TSK/TEA unexplained for the buyer |
| 3 | User control and freedom | 3 | Simple page, skip link, theme, brand home |
| 4 | Consistency and standards | 3 | Logg inn in content not header; static rows look clickable |
| 5 | Error prevention | 2 | Only CTA is Logg inn; strangers have no account (invite only) |
| 6 | Recognition rather than recall | 3 | Icon + one-liner per module |
| 7 | Flexibility and efficiency | n/a | Single-purpose marketing page |
| 8 | Aesthetic and minimalist | 2 | Flat; six equal rows, three equal blocks, no focal point |
| 9 | Error recovery | 3 | Little can go wrong |
| 10 | Help and documentation | 2 | No how-to-start, what it replaces, or price |
| Total | | 23/36 | Acceptable (64%) |

## Design specificity
Copy is product-specific; composition is the app's list screen with marketing copy (hero + 6-row module inventory + 3 prose blocks + footer). Signature idea (green light, I dag StatusBand "I orden", countdown rows) absent; no product shown. Detector: 0 findings (landing-page.tsx, site-footer.tsx, 6 ui components). Overlay blocked by CSP (no wasm-unsafe-eval, connect-src 'self').

## Priority issues
1. [P1] Desktop composition never uses the width: PageFrame wide, text capped at 640px (max-w-text/max-w-prose), rows bleed full width; at 1440 main 1425px vs text 640px; Logg inn stranded far right. Fix: centred ~72rem container, two-column hero (copy + product picture), module grid capped to container. /impeccable layout
2. [P1] Product and signature idea missing (0 images). Fix: static hero composition of real StatusBand + 3 ListRows with KindBadges, labelled "Eksempel", no real-looking data. /impeccable bolder
3. [P1] Primary action wrong for newcomers: Logg inn only button; Ta kontakt last, Mangler box in dev. Fix: Ta kontakt primary, Logg inn to header secondary, three-step "Slik kommer skolen i gang"; set operator.email (spec 0027 AC-8). /impeccable onboard, /impeccable clarify
4. [P2] Inventory instead of argument: six equal rows in nav order; differentiators unstated. Fix: four job-shaped chunks (Hver morgen / Gjennom året / Når noe skjer / Ved tilsyn); fold privacy row into Skolens data; promising H1. /impeccable clarify
5. [P2] Type has no weight, seams: H1 32px then 13px muted caps labels; 14px muted row details; 24px bare strips (gap-6, py-8); legal links duplicated. Fix: display step for hero, real h2s, full-contrast row text, close seams, drop inline legal links. /impeccable typeset, /impeccable polish

## Persona red flags
- Jordan: only Logg inn; no address; TSK/TEA unknown; no next step after contact.
- Riley: static rows look clickable; hairlines across 1920+ with content left; Mangler callout if shipped.
- Casey (390): mostly fine; long grey middle of six three-line rows.
- Faglig leder at office desk: no product screen, no tof § 6-6, no comparison to Word/Excel/admin module, no setup effort; half-empty wide page reads unfinished.

## Minor observations
- Only colour is header band and button; cold.
- Product name never gets a moment.
- Decorative row icons.
- Lead wraps at 640px beside ~800px empty.
- Body bg on html (false positive).
- 390 measured via A's Playwright shots; Chrome min 485.

## Questions
- Shouldn't the one thing shown be the literal green light?
- Is the page for invited schools or strangers from search?
- Should the landing compose system parts like a timetable poster rather than the app's list grammar?
