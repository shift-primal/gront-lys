# 0009. Transactional email: the decision record

Back to [the build spec](index.md).

## Context

Scope feature #9 asks for reliable outgoing email: invitations (#10, #11), password resets (spec 0006), and later notification digests (#30). It must land in the inbox, not spam. It must send a templated bokmål email, make bounces and failures visible, and never carry student or health data.

What exists today (spec 0006): a `send_email` Graphile task behind an `EmailTransport` port, with two transports. `outbox` writes JSON files in dev and test. `disabled` logs one line in production and sends nothing. The only email is the password reset, plain text, rendered from Paraglide messages. The job payload holds the address, the template id and the link. Nothing records whether an email arrived.

Spec 0001 picked Amazon SES in `eu-central-1` with React Email, a `packages/email` package, and an SES bounce webhook. While designing this feature, it turned out that SES would be the only reason to have an AWS account: SES, an IAM user for the key, and SNS (AWS's notification service) to carry bounces back. Spec 0001 already counted "AWS for SES" among five vendors with US parent companies that the privacy page must explain.

The forces: you are a solo builder, so every account, credential and moving part costs time. The product promises GDPR by design and EU data, so a vendor with an EU parent removes a transfer question rather than answering it. Volume is small (a few hundred to a few thousand emails a month at first). Mail carries live links (reset tokens, later invites), so the links must stay on our own origin and the record of who got what must not become a second copy of anyone's address. There is no product domain yet, so production cannot send until one exists. The build approach is Tracer Bullet.

> ⚠️ Premise note: the scope row reads as "turn on SES". The real decision was whether to bring AWS in at all for one service. Reopening the provider choice was the right framing. Spec 0001 recorded SES before the cost of IAM plus SNS for one solo builder was weighed against EU native providers.

## Options considered

### Option 1: Amazon SES, as spec 0001 planned

The worker sends with `@aws-sdk/client-sesv2` in `eu-central-1` using a scoped IAM user key. A configuration set publishes events to an SNS topic, which posts to `/api/email/events`. The route checks the SNS signature, then updates the row. Account level suppression stops repeat bounces.

**Pros**:
- Cheapest per email (about $0.30 for 3,000) and very good deliverability.
- Signed webhooks (SNS signature version 2).
- Custom MAIL FROM gives SPF alignment as well as DKIM.

**Cons**:
- An AWS account, IAM, SNS and an SNS signature check, just for email.
- A US parent company: another transfer to explain on the privacy page.
- Leaving the SES sandbox needs a request to AWS.

### Option 2: Mailjet (chosen)

The worker sends through Mailjet's Send API v3.1 with `node-mailjet`, setting `CustomID` to our delivery id. Mailjet posts events (`sent`, `bounce`, `blocked`, `spam`) to `/api/email/events` with basic auth in the callback URL. Mailjet excludes hard bounced and complaining addresses on its own.

**Pros**:
- A French company with a Swedish parent (Sinch), data in the EU: no US transfer for email.
- One account and one API key; the free plan (6,000 a month, about 200 a day) covers the start.
- `CustomID` comes back in every event, so events find our row directly.
- An official read only MCP server for looking at real sending data.

**Cons**:
- Webhooks are not signed; basic auth over HTTPS is the only protection Mailjet offers.
- No custom bounce domain, so DMARC passes on DKIM only.
- It also runs marketing mail, so it shares IP reputation with marketing senders.
- It keeps message content on its side for its retention period.

### Option 3: Brevo

A French transactional API with webhooks that send a bearer token or basic auth, and tags that come back in events.

**Pros**:
- EU company and EU data; a slightly bigger free tier (300 a day).
- Webhook authentication by token.

**Cons**:
- Its roots are in marketing; much of the product is unused here, and IPs are shared with marketing senders.
- A webhook cap (40 across marketing and transactional) that is unlikely to matter, but is one more limit.
- Matching events to our row through tags is less direct than Mailjet's `CustomID`.

### Option 4: Resend

A developer focused API from the team behind React Email, with Svix signed webhooks and an EU sending region.

**Pros**:
- The nicest developer experience, and React Email is its own project.
- Signed webhooks.

**Cons**:
- A US company: the same transfer question as SES, with less certainty about where logs are stored.
- Younger than the others.

Also looked at and set aside: Postmark (excellent deliverability, but data in the US only), and Scaleway Transactional Email (EU native, but its events go through Scaleway's own SNS style topic service, so the same setup effort as SES).

## Rationale

The deciding forces are the solo builder and the GDPR promise. With SES, the cheapest per email option costs the most to run: a whole cloud account with IAM and SNS, plus a US parent company on the privacy page. Mailjet gives one EU vendor, one key, and a free tier that covers the volume. That beats both the few cents SES saves and the signed webhooks SES and Resend offer. Brevo was close. Mailjet won on `CustomID` round trips, which let an event find its row even when the worker never saved the message id (the crash between sending and saving).

The unsigned webhook is the real cost, and the design contains it rather than ignoring it. The route checks a long random secret in constant time before it reads anything. An event changes nothing unless it names a real delivery id with a matching message id. The worst a leaked secret allows is mislabelling delivery rows: it cannot send mail or read data. An IP allowlist was rejected, because Mailjet's ranges change without notice and a stale list would silently drop bounces.

The rest follows the same lines. The delivery row stores no address, because the account or invite it points to already has one; a second copy would only grow the GDPR surface (#44). One row with its latest state, moved forward by a pure rule in core, is enough to say "this invite bounced" and is safe against duplicate or late events. A provider event outranks our own `failed`, because it is proof Mailjet took the message. React Email with an HTML part and a text part was kept from spec 0001: a bare text reset looks less trustworthy next to phishing, and a text part keeps screen reader clients and spam filters happy. Production stays `disabled` until a product domain exists. You chose to wait for that domain rather than send from `haugestol.com`, and building now with stubbed tests lets the leader invite and #11 build on the template system meanwhile.

Smaller calls made in the design, with the runner up: 5 attempts, about 4 minutes (runner up: 3, which loses a reset to a one minute blip); Sentry on failures and complaints only (runner up: every bounce, too noisy); 90 day retention (runner up: 30 days, tight after a holiday); `node-mailjet` was your pick over plain `fetch` (fine; it costs axios in the worker); preview server on port 3002 because the web app uses 3000; email colours as hex copied from `tokens.css` with a test, because mail apps have no CSS variables; the app role inserting the row directly under an insert only policy, rather than a security definer function writing to a forced RLS table (no such function exists in the repo yet, and the insert policy follows the `account_event` pattern).

The cross check on another model (Sonnet) found twelve gaps, all applied: a bounce after `delivered` must still count (Mailjet's `sent` only means the receiving server took it); the events route answers 500 on infrastructure errors so Mailjet retries, instead of losing events behind a 200; the legacy payload path was dropped because production has no accounts; and the mechanics of RLS grants, the queue transaction, last attempt detection, the transport result, per message errors in Send API v3.1, the column writes on each move, the `markSent` race, and the env split are now named in the build spec.

### Reconciled with school provisioning (spec 0008)

This spec was drafted as 0008 while school provisioning was designed and built in parallel. Provisioning took the number, so this one became 0009. Provisioning milestones 1 and 2 shipped first, and they changed what #9 has to do for invites:

- Spec 0008 builds its own invite tokens in `member_invite` (hash only, 7 days, one use, the link in the URL fragment). It made a rule that the raw token is never stored and never queued in a job. Its cross check had dropped "also queue the email now" for exactly that reason, and it handed #9 the question of how an emailed link travels.
- The admin writes run on the platform role, while this draft let only the app role queue email.
- `member_invite` rows are deleted on accept, so the draft's planned `invite_id` on `email_delivery` would have pointed at rows that vanish.
- `email_verified` stays false in spec 0008 because a copied link proves nothing about the mailbox.

**How the invite link travels.** Three options were weighed with you:

1. **The worker makes the token (chosen).** The job carries no link. Right before sending, the worker makes a token, stores only its hash through a definer function, and sends. Pros: spec 0008's rule holds as written, no new secret, and a token only email ever carried makes `email_verified` honest. Cons: the admin never sees an emailed link, and each retry makes a new token, so an unclear send leaves one dead email behind.
2. **Encrypt the link in the job** (runner up). The web makes the token as today, and the job carries it sealed with a key that web and worker share. Pros: the admin sees and emails the same link. Cons: a new secret in two apps, a key to rotate, and the token is still stored (only sealed), so spec 0008's rule would need rewording.
3. **Allow the raw link in the job.** The same exposure the reset link already has (Better Auth keeps reset tokens in its own table). Pros: the simplest. Cons: it breaks a rule spec 0008 made on purpose, and a failed job keeps a live 7 day link until cleanup.

Option 1 wins because the token path decides what a database read can leak. With option 1, a read of every table and the job queue gives no working invite. Option 2 gives the same only while the key stays apart from the database, and option 3 does not give it at all.

**Which delivery may replace the token.** The worker cannot find "its" invite by the old hash, because its own retries change that hash. So `member_invite.delivery_id` names the one delivery allowed to replace the token. Every admin action on the invite (copy a new link, email again, withdraw) moves or clears it, so an old job can never kill a newer link. The link goes from invite to delivery, and has no FK, because the invite row is deleted on accept while the delivery row stays 90 days. The runner up was a `member_id` on `email_delivery`, which records history but cannot tell a stale job from the current one.

**Admin choice.** You chose email first with the copy link as a fallback (runner ups: pick by environment, which leaves no fallback after a bounce; email only, which blocks production onboarding until the domain exists). The page shows the email's status in plain words, read from `email_delivery`, which the platform role could already read.

**Cross check of the reconciliation** (Sonnet, read only), all fixes applied on your pick: a check tying `delivery_id` to a live token would have broken the daily `auth_cleanup` (which nulls old tokens) and a rollback, so it was dropped and the definer function's live token guard is enough; "Send på e-post igjen" keeps the old link working until the worker replaces it, instead of killing it before the email exists; the sources for a resend, the status read path through `leaderRows` and `leaderState`, the accept details, the moved token helpers, and the race after the worker issues its token are now named in the build spec.

**Smaller calls:** the worker's new token gets a fresh 7 day expiry from the moment of sending, not from the admin click (the link should work 7 days from when it arrives); the invite email has its own footer, because "kontakt faglig leder" makes no sense to the faglig leder; `invite_superseded` sends no Sentry event, because it is the normal result of an admin changing their mind.

## References

**Project sources**:
- Spec 0001 (stack): the Email row, `packages/email`, the provider webhook route rule, the expand then contract deploy rule, the vendor list.
- Spec 0006 (sign in): `send_email`, the `EmailTransport` port, `outbox` and `disabled`, the link origin check, the 7 day failed job cleanup.
- Spec 0002 (tenancy): forced RLS, the app and platform roles.
- `AGENTS.md`: functional core, `Result` types, Paraglide strings, the redacting logger, Secrets Manager through varlock.
- Installed skills: `react-email` (render with `plainText`, Tailwind with `pixelBasedPreset`, the preview server) and `email-best-practices`.

**Practices & standards**:
- SPF, DKIM and DMARC alignment for transactional senders; start DMARC at `quarantine` with `rua` reports on a fresh domain.
- Data minimisation (GDPR article 5(1)(c)): no second copy of addresses.
- Constant time secret comparison for webhook authentication.
- Expand then contract migrations.

**Links** (confirmed by the landscape check on 2026-10-04):
- Mailjet Email API: https://www.mailjet.com/products/email-api/
- Brevo transactional email: https://www.brevo.com/products/transactional-email/
- Scaleway Transactional Email: https://www.scaleway.com/en/transactional-email-tem/
- Scaleway TEM webhooks: https://www.scaleway.com/en/docs/transactional-email/how-to/create-webhooks/
- Amazon SES pricing: https://aws.amazon.com/ses/pricing/
- Amazon SES send API: https://docs.aws.amazon.com/ses/latest/dg/send-email-api.html
- Postmark pricing: https://postmarkapp.com/pricing

The check could not confirm Mailjet's webhook authentication or `CustomID` from the official API docs. Both come from knowledge of Mailjet's Event API, and build tasks 3 and 4 read those docs before writing the code.
