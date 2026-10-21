# 0027. Public pages: rationale

The decision record behind [index.md](index.md). `/develop` reads index.md; this file explains why.

## Context

A school must sign the processing agreement before its data goes in (spec 0008 records it), and account holders need a privacy notice. Until now `/` sent everyone signed out to `/logg-inn`, no page said `noindex`, and no `robots.txt` or sitemap existed. The lawyer's answers (#120) decide the legal wording, so this spec builds everything that does not depend on them and marks the rest.

## Options considered

### Option 1: pages in `apps/web`, `noindex` by default (chosen)

Server rendered file routes next to the app, one `robots` meta tag in the root route that public pages override.

**Pros**:
- One deploy, one origin, the same design system and CSP; spec 0001 already put the public pages in `apps/web`.
- A new app page is never indexable by accident.

**Cons**:
- The landing page loads the app's JavaScript to hydrate, which a static page would not need.

### Option 2: a separate static site

A small static build on its own subdomain.

**Pros**:
- No JavaScript, fastest possible page.

**Cons**:
- A second deploy, a second CSP and design copy, and the sign in link crosses origins. Not worth it for four pages.

### Option 3: block app pages in `robots.txt` instead of `noindex`

**Cons**:
- A disallowed page can still be indexed from outside links, and the crawler never reads its `noindex`. Robots rules steer crawling; the meta tag decides indexing.

### Smaller calls

- **The agreement as its own page**, not a section of the terms: the school signs it on its own, and `dpa_version` (spec 0008) names it.
- **ASCII paths** (`/vilkar`, like `/arsplan`): no percent encoded links.
- **Draft legal pages out of the index**: draft legal text should never be what a search shows; the landing page is indexable at once.
- **Operator facts in one file**: the name, org number and email are data, not words, and are filled in once.
- **No JSON-LD**: little gain for a four page site; easy to add later.

## Rationale

Option 1 keeps the public pages inside the stack spec 0001 chose, with the safest default (nothing indexable unless it says so). Everything legal that is still open is visible on the page as a "Mangler" box, so nobody mistakes the draft for the agreement.
