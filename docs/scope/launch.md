# Epic: Launch

What the first real school needs around the product. Back to [the scope index](./index.md).

## Slice 9: Ready for the first school

### 35. Landing, privacy, and terms pages
One public page that says what the product is and how to get in touch, with basic SEO metadata and a social card, plus a privacy page and terms (including the data processing agreement schools sign). A real 404 page, `robots.txt`, and a sitemap for the public pages only.
**Done when:** the public pages load fast, meet WCAG 2.1 AA, have titles and descriptions, and are the only pages search engines can index; privacy and terms are linked from the login.
**Carried in from #7 (spec 0006):** replaces today's signed out redirect from `/` to `/logg-inn`.
- [ ] Build it: `/develop landing, privacy, and terms pages`

### 36. Error monitoring and usage stats · needs a decision
Error monitoring and a health check, plus privacy friendly usage counts (which features get used, how long the inbox takes to clear) with no cookies and no personal data.
**Done when:** a server or browser error reaches you with enough context to fix it and no personal data; usage counts are visible in one place; no cookie banner is needed.
- [ ] Design it (spec): `/architect error monitoring and usage stats`

### 54. Retention, purge and redaction · in-progress · needs a decision · GA
Make the privacy promises real before the first school: a nightly job that anonymises leavers and purges closed schools, the retention periods named as product choices (not tof § 5-5 (4), which covers records Grønt Lys does not hold), and a button to redact a student's name or a health remark from a case entry. From the pre-ship review on 2026-10-18 (Known limits: case redaction, retention) and the Deferred purge of closed schools.
**Done when:** leavers are anonymised and a closed school's data is deleted on schedule by a tested job, in the purge order the Deferred list records; the faglig leder can redact an entry behind step up and the case keeps a trace that it was redacted; the DPA and the art. 30 record name the periods.
Being built in the thread "Wire up redaction and retention" (draft PR), which also carries the product domain leftovers.
- [ ] Design it (spec): `/architect retention, purge and redaction`

### 55. Strict Content Security Policy · needs a decision
Script and style rules with nonces for TanStack Start's inline hydration script, so the security headers are complete before the first public page goes live (Known limits).
**Done when:** every page sends a CSP with no `unsafe-inline` for scripts, hydration still works, and an e2e check fails if the header goes missing.
- [ ] Design it (spec): `/architect strict content security policy`

## Next

### 48. Report a problem
A "report a problem" button (F-004) that sends a short description, the page, and the school to you as support, without personal data about students.
**Done when:** any signed in user can send a problem report from any page and gets a confirmation; you receive it with the page and school attached.
- [ ] Build it: `/develop report a problem`
