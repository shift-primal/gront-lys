# Epic: Launch

What the first real school needs around the product. Back to [the scope index](./index.md).

## Slice 9: Ready for the first school

### 35. Landing, privacy, and terms pages · done
A public landing page with SEO metadata and a social card, privacy, terms and the data processing agreement (structure and facts built, the lawyer's wording waits on [issue 120](https://github.com/shift-primal/gront-lys-app/issues/120)), a real 404 page, `robots.txt`, and a sitemap for the public pages only. Done · spec [0027](../specs/0027-public-pages/index.md) · code in `apps/web/src/features/public/`, record in [docs/privacy/records-of-processing.md](../privacy/records-of-processing.md)

### 36. Error monitoring and usage stats · needs a decision
Error monitoring and a health check, plus privacy friendly usage counts (which features get used, how long the inbox takes to clear) with no cookies and no personal data.
**Done when:** a server or browser error reaches you with enough context to fix it and no personal data; usage counts are visible in one place; no cookie banner is needed.
Tasks: [issue 136](https://github.com/shift-primal/gront-lys-app/issues/136)

### 55. Strict Content Security Policy · done
Script and style rules with nonces for TanStack Start's inline hydration script, so the security headers are complete before the first public page goes live. Done · spec [0001](../specs/0001-stack-architecture/index.md) · code in `apps/web/src/features/shell/csp.ts`, `apps/web/src/nitro/security-headers.ts`

## Next

### 48. Report a problem · in-progress
A "report a problem" button (F-004) that sends a short description, the page, and the school to you as support, without personal data about students.
**Done when:** any signed in user can send a problem report from any page and gets a confirmation; you receive it with the page and school attached.
In progress · spec [0031](../specs/0031-report-a-problem.md) (Sentry User Feedback, no migration) · tasks: [issue 157](https://github.com/shift-primal/gront-lys-app/issues/157)
