# Epic: Launch

What the first real school needs around the product. Back to [the scope index](./index.md).

## Slice 9: Ready for the first school

### 35. Landing, privacy, and terms pages · in-progress
One public page that says what the product is and how to get in touch, with basic SEO metadata and a social card, plus a privacy page and terms (including the data processing agreement schools sign). A real 404 page, `robots.txt`, and a sitemap for the public pages only.
**Done when:** the public pages load fast, meet WCAG 2.1 AA, have titles and descriptions, and are the only pages search engines can index; privacy and terms are linked from the login.
spec [0027](../specs/0027-public-pages/index.md) · the legal text waits on [issue 120](https://github.com/shift-primal/gront-lys-app/issues/120) · code in `apps/web/src/features/public/`
Tasks: [issue 128](https://github.com/shift-primal/gront-lys-app/issues/128)

### 36. Error monitoring and usage stats · needs a decision
Error monitoring and a health check, plus privacy friendly usage counts (which features get used, how long the inbox takes to clear) with no cookies and no personal data.
**Done when:** a server or browser error reaches you with enough context to fix it and no personal data; usage counts are visible in one place; no cookie banner is needed.
Tasks: [issue 136](https://github.com/shift-primal/gront-lys-app/issues/136)

### 55. Strict Content Security Policy · needs a decision
Script and style rules with nonces for TanStack Start's inline hydration script, so the security headers are complete before the first public page goes live.
**Done when:** every page sends a CSP with no `unsafe-inline` for scripts, hydration still works, and an e2e check fails if the header goes missing.
Tasks: [issue 127](https://github.com/shift-primal/gront-lys-app/issues/127)

## Next

### 48. Report a problem
A "report a problem" button (F-004) that sends a short description, the page, and the school to you as support, without personal data about students.
**Done when:** any signed in user can send a problem report from any page and gets a confirmation; you receive it with the page and school attached.
Tasks: [issue 157](https://github.com/shift-primal/gront-lys-app/issues/157)
