# 0001. Stack and architecture: rationale

The decision record for [index.md](index.md). `/develop` builds from `index.md`; this file explains why.

## Context

> ⚠️ Premise note: the chosen hosting puts the web app, the worker, the Coolify control panel, Umami and pull request previews on one server. For a product whose whole promise is trustworthy legal records, that server is a single point of failure. It does not risk the data (Postgres lives at Neon, files in locked object storage), but it does mean downtime until the server is rebuilt, and you are the only person who can rebuild it. With no uptime promise to schools and a solo builder, this is an acceptable trade today, provided the rebuild is written down and rehearsed (see Follow-up in `index.md`). Revisit it when the first paying schools depend on the app daily; the managed Azure setup (Option 2) is the ready alternative.

Faglig leder is a new SaaS for Norwegian driving schools. It is a compliance cockpit built around one inbox, one case model and one compliance status (see `docs/domain-research/index.md` and `docs/scope/index.md`). Many schools share one installation. Four roles log in from the first release. The records are legal evidence for the inspection authority, so they must be append only, safe from silent overwrites, and exportable as archived PDFs that can later be shown to be unchanged.

The forces on the stack come straight from the scope. You are a solo builder with no deadline, so every extra service and every server you operate is time taken from features. You stated a preference for as few separate services as possible, and then, after seeing the cost of a managed cloud, that low running cost matters more. GDPR applies by design: students are pseudonymous, health data is guarded, you act as data processor for each school, and personal data must stay in Norway or the EU. The product must meet WCAG 2.1 AA, work at 390 px wide, keep every string in one place (bokmål now, more languages later), and send no tracking cookies. The first release needs live inbox updates, scheduled checks (deadlines, the four day TSK rule, leader deviations, digests), transactional email, two factor login with step up confirmation, bulk import, and archived PDFs.

There is no code yet and no `AGENTS.md`. The Neon MCP server is connected in your tools, and the `shadcn` agent skill is installed at user level. The build approach is Tracer Bullet: one thin real thread through every layer first, so the stack must be able to stand up end to end on day one and grow one feature at a time.

Not deciding means the scaffold (scope feature #1) cannot start, and every foundation spec after it (tenancy, case model, permissions, design system) would be written against guesses.

## Options considered

Each option is a complete stack, described as its best advocate would. All four share the same code stack (TypeScript, TanStack Start, Drizzle, Better Auth, Graphile Worker, SSE over LISTEN/NOTIFY, Playwright PDFs); they differ in where it runs and which vendors hold the data.

### Option 1: Coolify on one Hetzner VPS, with Neon Postgres

Web and worker as containers under a self hosted Coolify on a Hetzner VPS in Germany, Neon in Frankfurt, Hetzner Object Storage with Object Lock for evidence, Amazon SES, Sentry EU (free tier) and self hosted Umami. (basis: monolith first; database backed queue first)

**Pros**:
- Cheap: about €40 to €60 a month all in, most of it Neon.
- Hetzner Object Storage supports Object Lock in compliance mode, so evidence can be made untouchable. (basis: Hetzner's Object Lock retention docs)
- Coolify gives a simple deploy panel with TLS and previews.

**Cons**:
- One server is a single point of failure, and you patch, secure and rebuild it, including Coolify itself.
- Five vendors (GitHub, Hetzner, Neon, AWS for SES, Sentry), plus self hosted Coolify and Umami to keep updated.

### Option 2: Azure Container Apps in Germany West Central, with Neon Postgres in AWS Frankfurt

Web and worker as managed containers on Azure, evidence in Blob Storage with locked immutability, email through Azure Communication Services (data location Europe), errors, logs, uptime and usage stats in Application Insights, infrastructure in Bicep. The database stays on Neon in the same city. (basis: managed application platform over self operated hosting for a solo builder; database backed queue first)

**Pros**:
- Only three vendors (GitHub, Azure, Neon), matching your stated priority.
- No server to patch; failed containers restart and deploys roll to a new revision.
- Proven WORM storage (write once, read many) for evidence, and managed identities instead of keys.
- Keeps Neon's branch per preview, point in time restore and tooling.

**Cons**:
- Several times the running cost of a VPS: roughly $70 to $130 a month all in.
- Two clouds: a small cross cloud latency and two vendors' outages.
- Application Insights is weaker at error triage than a dedicated tracker; Azure email is younger than SES.

### Option 3: Everything in Azure Norway East, with Azure Database for PostgreSQL

The same as Option 1, but in Oslo, with Azure's own managed Postgres instead of Neon.

**Pros**:
- One vendor for everything except code, and all data physically in Norway, a strong sales line for Norwegian schools.
- No cross cloud traffic.

**Cons**:
- Loses Neon's instant branch per preview; previews need template databases on a shared server.
- Loses Neon's tooling (MCP server, skills) and its fast point in time branching for recovery.
- GDPR does not require Norway; EU residency already satisfies it, so the extra effort buys marketing, not compliance.

### Option 4: Neon as the whole backend platform

React app using Neon's Managed Better Auth, Neon Object Storage, Neon Functions and scheduled triggers, and the Data API.

**Pros**:
- The least code and infrastructure of all, and one vendor for data, files and auth.

**Cons**:
- Managed Better Auth lists MFA as "coming soon" and organizations as partial, and you cannot add plugins yourself, so two factor and step up (scope feature #12) would wait on the vendor. (basis: Neon's Managed Better Auth roadmap and plugins pages)
- Neon Object Storage stores Object Lock and versioning config but does not enforce it, so it cannot guard evidence. (basis: Neon's S3 compatibility page)
- Heavy lock in to one vendor's newest products for a system of record.

## Rationale

The shape comes first. A solo builder with a few schools at launch is squarely in "monolith" territory, and the only real reason for a second process is that scheduled checks, email and PDF rendering must not run inside web requests. So the stack is one codebase and two processes, and every choice was tested against one question: can one person run this at 2 am? That is why Postgres is used for jobs (Graphile Worker) and for live events (LISTEN/NOTIFY) instead of adding Redis or a hosted pub/sub. The inbox only needs "something changed, refetch", and sending IDs rather than data keeps permissions in one place, which spec #5 depends on.

Data residency and GDPR decided most provider picks. Neon's list of regions has no Nordic option, so Frankfurt is the closest EU region, which is why the VPS sits in Germany rather than Helsinki: a Finland to Frankfurt round trip on every query would slow every inbox load and every job. Managed Better Auth was ruled out by Neon's own docs (no MFA, partial organizations, no custom plugins); self hosted Better Auth is the same library in the same database and keeps feature #12 under your control.

The hosting decision was revisited once, and the record should show why it came back here. When you asked for as few services as possible, a managed Azure setup (Option 2) was worked through in detail: three vendors, no server to patch. Two findings along the way: Neon's Azure regions no longer accept new projects, so the database would have stayed on AWS Frankfurt anyway; and a helper's claims that Container Apps and EU email were unavailable in Germany West Central proved wrong on Microsoft's own pages. The deciding factor was cost: roughly $70 to $130 a month against about €40 to €60 here, before a single school pays. Checking Hetzner's docs also removed the VPS setup's biggest weakness: Hetzner Object Storage supports Object Lock in compliance mode, so evidence is as tamper proof as on Azure. What you accept in return is operating the server yourself, as the premise note says. Sentry stays on its free tier, even under the "fewest services" preference, because monitoring that runs on the box it watches goes blind exactly when that box fails.

Some of your choices differ from what I recommended, and each is a reasonable trade you are making knowingly. You chose TanStack Start over Next.js: stronger end to end type safety and a simpler server model, at the cost of a shorter track record, so pin versions and read release notes. You chose a pnpm monorepo over a single package: more config up front, but clear boundaries between web, worker and shared domain code. You chose self hosted Coolify on a Hetzner VPS over a managed platform: much cheaper and fully in your control, but you own patching, the control panel and recovery. You chose self hosted Umami over Plausible Cloud: free and private, at the cost of one more container on the same server.

Local secrets changed after the scaffold, during #3. This spec first said a git ignored `.env` file, because it needs no extra service. You then moved to Varlock with your Bitwarden vault. Now the database role passwords for dev and test no longer sit in a plain file on your disk, and the committed `.env.schema` documents every variable, the job `.env.example` used to do. What you accept in return: local commands must run through `varlock run`, and the first run asks for your master password. Varlock also resolves the whole schema on every run, so `pnpm test` fetches the dev URLs too; harmless, just a little slower. CI and Coolify keep their own secret stores, so each secret name is set in three places. Bitwarden holds only credentials, never school data, so it is not a data processor and stays off the processor list.

Local secrets changed a second time on 2026-09-30: from the Bitwarden password manager vault to Bitwarden Secrets Manager, still read through Varlock. The vault needed a master password and an unlocked `bw` session. A Git hook or an editor test runner could not answer the prompt, and tools that each unlocked their own session logged each other out, so a `bw-session` helper had to share one. Secrets Manager replaces all of that with a machine account token in the login keyring: no prompt, no session to share. Flat keys with a `DEV_`, `TEST_` or `PROD_` prefix also make the scripts simpler than item fields did; `db:rotate` and the Coolify sync now find a secret by its key. Secrets Manager is the one home, and GitHub and Coolify hold copies pushed by `pnpm secrets:github` and `pnpm secrets:coolify`, so the "three places" above became one source and two pushed copies. Options considered: keeping the vault with the shared session helper (already working, but brittle and blocked every non interactive run). What you accept in return: `.env.schema` points at secrets by id, since the Varlock plugin reads nothing else, so each line needs its key in a comment; the token on your machine reaches production secrets; `bws` takes a value only as a command argument, so during a rotation each new connection string shows in the process list for the length of one call; and a new machine needs a fresh access token, shown only once when you create it. Secrets Manager's free plan covers one project and one machine account (check current limits), and Bitwarden stays off the processor list for the same reason as before.

Choices I made without asking, with the runner up:
- **Driver `pg` over TCP** (runner up: Neon's serverless HTTP driver): the app is a long running server, and TCP gives transactions and LISTEN.
- **TanStack Query for client data** (runner up: router loaders with `router.invalidate()`): targeted invalidation is what live updates need.
- **PDFs rendered from server side HTML with `page.setContent`** (runner up: the worker browsing an internal print route with a signed token): no service login and no web dependency for the worker.
- **`date-fns` with `@date-fns/tz`, rules in `Europe/Oslo`** (runner up: the Temporal polyfill): proven today, and it makes the four day rule a calendar question.
- **`pino` to stdout** (runner up: a hosted log service): Coolify already collects container logs, and nothing leaves the EU.
- **Better Auth rate limiting in database storage** (runner up: in memory): survives restarts.
- **Nightly `pg_dump` encrypted with `age` into a locked bucket, run as a Graphile cron task** (runner up: a Coolify scheduled task): the same monitoring (Sentry Crons) as every other job, and the server holds only the public key.
- **Neon region `aws-eu-central-1`** (runner up: `aws-eu-west-2`, London): the closest EU region to Norway that Neon offers.
- **Previews branch from a fake data `preview-base` Neon branch, never from production** (runner up: an anonymized copy of production): no real personal data leaves production.
- **VPS of about 4 vCPU and 8 GB RAM** (runner up: 2 vCPU and 4 GB): Chromium, Coolify, Umami with its database, and up to two previews need the headroom.

## References

**Project sources** (verifiable, in this repo or your tools):
- `docs/scope/index.md` and `docs/scope/foundations.md`: product decisions, build approach, feature #1 intent
- `docs/domain-research/index.md`: observed tech of the original, non functional signals, open questions for `/architect`
- Neon account region list and Neon docs, read through the connected Neon MCP server on 2026-09-25
- The installed skills listed under Implementation skills in `index.md`
- `docs/runbooks/secrets-manager.md`, `.env.schema` and the `db:rotate`, `secrets:github` and `secrets:coolify` scripts: the Secrets Manager layout as built

**Practices & standards**:
- Monolith first; extract services only when a measured bottleneck forces it
- Database backed queue first; transactional enqueue (the outbox idea)
- Expand and contract migrations for deploys without downtime
- Least privilege access: separate storage credentials per purpose
- GDPR data minimisation and EU data residency; processors listed in the data processing agreement; article 17(3)(b) for evidence kept under legal obligation
- WCAG 2.1 AA
- OWASP session management guidance (httpOnly, Secure, SameSite cookies; rate limited sign in)

**Links** (web verified during this design conversation):
- TanStack Start docs: https://tanstack.com/start/latest
- Better Auth docs: https://www.better-auth.com/docs
- Graphile Worker on npm: https://www.npmjs.com/package/graphile-worker
- Neon docs: https://neon.com/docs/
- Neon regions (Azure regions deprecated): https://neon.com/docs/introduction/regions
- Neon Managed Better Auth roadmap: https://neon.com/docs/auth/roadmap
- Neon Managed Better Auth plugins: https://neon.com/docs/auth/guides/plugins
- Neon Object Storage S3 compatibility: https://neon.com/docs/storage/s3-compatibility
- Hetzner Object Storage, Object Lock retention: https://docs.hetzner.com/storage/object-storage/howto-protect-objects/protect-object-lock-retention/
- Azure Container Apps pricing (region list): https://azure.microsoft.com/en-gb/pricing/details/container-apps/
- Azure Communication Services and the EU Data Boundary: https://learn.microsoft.com/en-us/azure/communication-services/concepts/european-union-data-boundary
- Azure Communication Services data residency: https://learn.microsoft.com/en-us/azure/communication-services/concepts/privacy
