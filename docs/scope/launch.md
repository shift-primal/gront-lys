# Epic: Launch

What the first real school needs around the product. Back to [the scope index](./index.md).

## Slice 9: Ready for the first school

### 35. Landing, privacy, and terms pages · done
A public landing page with SEO metadata and a social card, privacy, terms and the data processing agreement (structure and facts built, the lawyer's wording waits on [issue 120](https://github.com/shift-primal/gront-lys-app/issues/120)), a real 404 page, `robots.txt`, and a sitemap for the public pages only. Done · spec [0027](../specs/0027-public-pages/index.md) · code in `apps/web/src/features/public/`, record in [docs/privacy/records-of-processing.md](../privacy/records-of-processing.md)

### 36. Error monitoring and usage stats · needs a decision
Error monitoring and a health check, plus privacy friendly usage counts (which features get used, how long the inbox takes to clear) with no cookies and no personal data.
**Done when:** a server or browser error reaches you with enough context to fix it and no personal data; usage counts are visible in one place; no cookie banner is needed.
Tasks: [issue 136](https://github.com/shift-primal/gront-lys-app/issues/136)

### 57. UI rework (Sanntid) · in-progress · GA
Replace the 2026-10 handoff look on every page with the Sanntid direction: light and calm, square rows with a countdown, a soft status band, the case's steps as a route line, and a grouped menu with one Meld entry. All of it lands before the release.
**Done when:** every page uses the new tokens and components from `packages/ui`, the handoff is marked superseded, `design.md` describes the new system, and the pages pass WCAG 2.1 AA at 390px and on desktop in light and dark.
Spec [0032](../specs/0032-ui-rework-sanntid/index.md) · tasks: [issue 200](https://github.com/shift-primal/gront-lys-app/issues/200)

### 55. Strict Content Security Policy · done
Script and style rules with nonces for TanStack Start's inline hydration script, so the security headers are complete before the first public page goes live. Done · spec [0001](../specs/0001-stack-architecture/index.md) · code in `apps/web/src/features/shell/csp.ts`, `apps/web/src/nitro/security-headers.ts`

## Next

### 48. Report a problem · done
"Meld fra om et problem" in the account menu (F-004) sends the text, the page and the school to Sentry User Feedback, the address only when a reply is wanted. Done · spec [0031](../specs/0031-report-a-problem/index.md) · code in `apps/web/src/features/support/`, `packages/core/src/support/`
