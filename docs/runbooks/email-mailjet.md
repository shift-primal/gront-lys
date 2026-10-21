# Runbook: going live with Mailjet email

An environment sends no email while `EMAIL_TRANSPORT` is `disabled` in its `.env.<env>`: a reset sends nothing and an invite by email ends "E-post er slått av. Kopier en lenke i stedet." ([spec 0009](../specs/0009-transactional-email/index.md), AC-7). These steps switch on real email through Mailjet. Do them in order: Mailjet refuses mail from a domain it has not verified, and DMARC quarantines mail whose DKIM does not pass.

Staging and production both send, each from its own Mailjet account so their events never mix ([spec 0012](../specs/0012-local-dev-railway-environments/index.md), AC-24): Mailjet keeps one callback URL per event and API key, and does not share a sending domain between sub-accounts. Do steps 2, 4 and 5 once per environment:

| | Production | Staging |
|---|---|---|
| Mailjet account | the main account | its sub-account (step 1) |
| `<domain>` | `grontlys.haugestol.com` | `staging-grontlys.haugestol.com` |
| `<app host>` | `grontlys.haugestol.com` | `staging-grontlys.haugestol.com` |
| Bitwarden project | `production-gront-lys` | `staging-gront-lys` |

You need `curl`, `dig` and `openssl` on your machine, and access to both projects in Bitwarden Secrets Manager ([Secrets Manager runbook](secrets-manager.md)). The `haugestol.com` zone is on Cloudflare; its mail (MX, SPF and DMARC on `haugestol.com` itself) is Domeneshop's, so leave those records alone.

## 1. The Mailjet account and the data processing agreement

1. Sign up at [app.mailjet.com](https://app.mailjet.com) with the company's details. The free plan is enough for resets and invites (about 200 emails a day); #30's digests need a paid plan first.
2. Mailjet's data processing agreement (DPA) is part of its terms of use, so accepting the terms accepts it. Mailjet belongs to Sinch, and its DPA link now leads to Sinch's (version 8 of 29 October 2025 when checked on 2026-10-21). Save a copy of the version in force ([Sinch DPA](https://sinch.com/legal/terms-and-conditions/other-sinch-terms-conditions/data-processing-agreement/)) as a PDF, with the date you signed up, beside your other processor agreements. Want a countersigned copy? Ask dpo@sinch.com, naming the Mailjet account.
3. Mailjet becomes a sub processor: it holds each recipient's address, the email itself and its delivery log for its own retention period. #35 adds it to the privacy page.
4. For staging, make a sub-account in the main account's settings (**Sub-accounts**; the free plan allows one), named `Grønt Lys staging`, and switch into it for staging's steps 2, 4 and 5. Account wide settings (step 3) stay on the main account.

## 2. The sending domain: SPF, DKIM and DMARC

1. In Mailjet, open the account settings, **Senders & Domains**, and add `<domain>`. Mailjet asks you to prove you own it with a TXT record (or a file on the domain). Add that record at your DNS host and wait until Mailjet shows the domain as verified.
2. On the same page, open the SPF and DKIM setup for `<domain>`. Add both records exactly as Mailjet shows them:

   | Type | Name | Value |
   |---|---|---|
   | TXT | `<domain>` | `v=spf1 include:spf.mailjet.com ~all` |
   | TXT | `mailjet._domainkey.<domain>` | the `k=rsa; p=…` key Mailjet shows |

   A domain may hold only one SPF record. If `<domain>` already has a `v=spf1` record, add `include:spf.mailjet.com` to it instead of adding a second one, or SPF fails for everything.

   **When `<domain>` is the app's own host.** Today each environment sends from its own host (`ikke-svar@grontlys.haugestol.com`, `ikke-svar@staging-grontlys.haugestol.com`), so `<domain>` is a `CNAME` to Railway ([bootstrap runbook](bootstrap-environment.md#8-domains)), and DNS allows no other record on a `CNAME`'s name. Skip the SPF row then: Mailjet's return path is its own domain, so receivers check SPF there and it passes, while DMARC passes on DKIM (step 3). Mailjet will show SPF as not set up; that is expected. The DKIM, DMARC and ownership records sit on their own names (`mailjet._domainkey.<domain>`, `_dmarc.<domain>`, and the `mailjet._…` TXT name Mailjet gives), so they fit beside the `CNAME`. Cloudflare adds `.haugestol.com` to a name itself: type `mailjet._domainkey.grontlys`, not the full name. If Mailjet ever asks for a TXT on `<domain>` itself, use its file option instead or send from another name.
3. Add DMARC, with reports to a mailbox you read. `<domain>` has no mailbox, so reports go to an address on `haugestol.com`, which needs no extra record because it is the same organisation's domain:

   | Type | Name | Value |
   |---|---|---|
   | TXT | `_dmarc.<domain>` | `v=DMARC1; p=quarantine; rua=mailto:kasper@haugestol.com` |

   Mailjet sends bounces through its own domain, so our mail never passes SPF alignment. DMARC passes on DKIM alone. That is fine, but it means a broken DKIM record sends every email to spam (`p=quarantine`).
4. Check from your machine (DNS can take up to an hour):

   ```bash
   dig +short CNAME <domain>                  # production: the Railway target (empty means proxied, see below)
   dig +short TXT mailjet._domainkey.<domain>
   dig +short TXT _dmarc.<domain>
   ```

   Production's record must be DNS only (grey cloud, [bootstrap runbook](bootstrap-environment.md#8-domains)); staging's is proxied, so its `CNAME` query answers nothing. Then wait until Mailjet shows the domain verified and DKIM valid (SPF stays not set up, as above).
5. Later, once a few weeks of `rua` reports show only passing mail, you may move DMARC to `p=reject` (spec 0009, Follow-up).

## 3. Tracking off for the whole account

The worker already turns open and click tracking off on every message (AC-4), so Mailjet never rewrites our links or adds a pixel. Turn it off for the account as well, so a later sender cannot switch it back on by mistake:

1. In Mailjet, open **Account**, **Tracking**, and set both open tracking and click tracking to **Disabled**. Only the main account can change this; it covers every API key and takes up to 10 minutes.

## 4. The secrets

Make the API key and a webhook secret for the environment, and store the secret values in its Secrets Manager project ([Add a secret](secrets-manager.md#add-a-secret)). Never reuse one environment's values for the other.

1. In that environment's Mailjet account (step 1), open **Account**, **API Key Management**, and copy its API key and secret key.
2. Make the webhook secret on your machine. It must be 32 characters or more (the web app refuses to boot with less), and hex keeps it safe inside a URL:

   ```bash
   openssl rand -hex 32
   ```

3. Store these:

   | Key | Value | Where |
   |---|---|---|
   | `MAILJET_API_KEY` | the API key | Bitwarden |
   | `MAILJET_API_SECRET` | the secret key | Bitwarden |
   | `MAILJET_WEBHOOK_SECRET` | the hex string from step 2 | Bitwarden |
   | `EMAIL_FROM` | `Grønt Lys <ikke-svar@<domain>>` (exactly this shape; anything else stops the worker at boot) | `.env.<env>`, not a secret |

   Note each Bitwarden secret's id for step 6. Do not change `EMAIL_TRANSPORT` yet; that is step 6.

## 5. The event callback

Mailjet tells us what happened to each email by calling `POST https://<app host>/api/email/events`. It signs nothing, so the URL carries basic auth with the webhook secret: user `mailjet`, password the secret. The route answers 404 until the web app has the secret (step 6), so set the callback now and expect it to start working after the deploy.

Set one callback for each of the four events the app reads (`sent`, `bounce`, `blocked`, `spam`) in Mailjet under **Account**, **Event tracking**, each with this URL and Version 2 (grouped events):

```
https://mailjet:<webhook secret>@<app host>/api/email/events
```

Set them in that environment's Mailjet account, so staging's sub-account points at staging. Staging's callback passes Cloudflare Access through the bypass for `/api/email/events` ([bootstrap runbook](bootstrap-environment.md#8-domains), step 6). Copy the secret straight from Bitwarden into the field; do not paste the full URL into a terminal, chat or note. An event that already has a callback can be edited in place on the same page.

Leave `open`, `click` and `unsub` without a callback: the route ignores them, and tracking is off anyway. You can also see and edit the callbacks in Mailjet under **Account**, **Event tracking**.

What the app expects from Mailjet, checked against its docs while building (spec 0009, milestones 4 and 5):

- **Grouped events.** `Version: 2` sends events in arrays; version 1 sends one per call. The route takes both.
- **Retries.** Mailjet wants a 200. On anything else it tries again every 30 seconds for up to 24 hours. The route answers 500 only when the database or something unexpected failed, and applying a batch twice is harmless (AC-6).
- **The message id.** `MessageID` is a number larger than JavaScript can hold exactly. The route reads it from the raw JSON text, so it matches the `provider_message_id` the worker stored. Do not replace that parser with a plain `JSON.parse` (`apps/web/src/features/email/events.ts`).
- **Send errors.** Mailjet's Send API v3.1 documents no message error codes for a rate or daily cap; its limits answer HTTP 429, which the worker retries (up to 8 attempts in all, spread over about half an hour). If Mailjet ever adds such a code, add it to `retryableMessageCodes` in `apps/worker/src/email/mailjet.ts`.

## 6. Switch to Mailjet

1. One pull request changes `.env.staging` and `.env.production`: `EMAIL_TRANSPORT=mailjet`, `EMAIL_FROM`, and `MAILJET_API_KEY`, `MAILJET_API_SECRET` and `MAILJET_WEBHOOK_SECRET` as `bitwarden("<id>")` with each environment's ids from step 4. Merge it; staging deploys it after `Check`.
2. Release it to production ([bootstrap runbook](bootstrap-environment.md), step 5): run the Promote workflow for that commit.
3. Check that both services came up. A missing or malformed value stops the service at boot with `Invalid environment:` in its Railway log, naming the key.
4. Check that the events route is live and guarded on both hosts. A request with no password must answer 401 (a 404 means the web app has no secret; on staging, a 302 means Cloudflare Access blocks it):

   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' -X POST https://<app host>/api/email/events
   ```

## 7. The live checks

These are the checks spec 0009 owes until real mail flows ([the email issue](https://github.com/shift-primal/gront-lys-app/issues/126)). You can try them on staging first (with addresses you own, never the demo accounts' `@example.no`); they count once they pass on production. Each status shows in the Neon SQL editor on that environment's branch:

```sql
select template, status, fail_reason, bounce_hard, problem, sent_at, delivered_at
from email_delivery order by queued_at desc limit 5;
```

1. **Gmail.** Sign out, ask for a password reset for your own admin account (use a Gmail address, or one that forwards to Gmail). Expect the email in the inbox, not spam, within a minute. In Gmail, **Show original** must say `SPF: PASS`, `DKIM: PASS` with domain `<domain>`, and `DMARC: PASS`. The row goes `sent`, then `delivered` once Mailjet's `sent` event arrives. That event proves the callback, the basic auth and the `MessageID` match together.
2. **Outlook and the admin status words.** Create a test school in `/admin` (for example "Testskole e-post", with any agreement date) and invite a leader at an Outlook or Hotmail address you own with **Send invitasjon på e-post**. Expect the email in the Outlook inbox, not junk, naming the school; the school page shows "E-post sendt", then "E-post levert". Do not accept it.
3. **A bounce.** Mailjet has no bounce test address, so use a mailbox that does not exist: on the test school, **Trekk tilbake**, then invite again with **Send invitasjon på e-post** to a made up address on a domain that rejects unknown mailboxes (for example `ingen-slik-person-<random>@gmail.com`). Expect the row to end `bounced` with `bounce_hard` true and a `problem` code, and the school page to show "E-posten kom ikke fram". Then **Trekk tilbake**, and **Avslutt skolen** on the test school. Closing is final, so it stays in the list as "Avsluttet". Each invite also made an account with no password for its address (spec 0008). Nobody can sign in to one; they stay until #44 brings account deletion.
4. **Privacy.** In Railway's logs for both services around these checks, the email lines carry delivery ids, templates and codes only: no `@`, no subject, no link. In Sentry, nothing new from these checks (a bounce sends no Sentry event).

Tick each item in [the email issue](https://github.com/shift-primal/gront-lys-app/issues/126) as it passes.

## Watching it after go live

- **Sentry errors** tagged `provider_rejected` or `attempts_exhausted` mean Mailjet refused a message or a send kept failing for 8 attempts (about half an hour). `link_refused` means a job carried a link off the app origin and nothing was sent: treat it as a security event. A warning "email sent, but its row could not be marked sent" means the mail went and the row stays `queued` until a Mailjet event moves it. The tags hold the delivery id and template; look the row up by that id. A run of them usually means the domain lost its verification or the API key changed.
- **A Sentry warning for a complaint** (`spam`) means someone marked our email as spam. One is noise; several in a week deserve a look at what we send.
- **Rows stuck in `sent`** for more than an hour mean events are not arriving: check the callbacks (step 5), and that `curl` from step 6 still answers 401.
- **The daily cap.** On the free plan Mailjet answers 429 past about 200 emails a day; the worker retries, then ends the row `attempts_exhausted`.

## Change a secret

- **Webhook secret leaked or due for a change:** make a new one (step 4), replace its value in Bitwarden, redeploy that environment in Railway, then update its four callbacks with the new URL (step 5). Between the deploy and the update Mailjet gets 401 and keeps retrying, so nothing is lost if you finish within 24 hours. A leaked secret lets someone mislabel delivery rows, never send mail or read data.
- **API key:** make a new key in Mailjet, replace both halves in Bitwarden, redeploy that environment in Railway, then delete the old key in Mailjet.

## Turn email off again

Set `EMAIL_TRANSPORT` back to `disabled` in `.env.<env>` and deploy it (production: release it). New emails end `failed` with `transport_disabled` and the admin pages say to copy a link instead. The Mailjet keys stay in Bitwarden, unused; the events route keeps taking late events for mail already sent.
