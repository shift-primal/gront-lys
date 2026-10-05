# Runbook: going live with Mailjet email

Production sends no email until you follow this runbook: `PROD_EMAIL_TRANSPORT` is `disabled`, so a reset sends nothing and an invite by email ends "E-post er slått av. Kopier en lenke i stedet." ([spec 0009](../specs/0009-transactional-email/index.md), AC-7). Once you own the product domain, these steps switch on real email through Mailjet. Do them in order: Mailjet refuses mail from a domain it has not verified, and DMARC quarantines mail whose DKIM does not pass.

You need a machine with `bws`, `secret-tool`, `jq`, `curl`, `dig`, `openssl` and the `coolify` CLI set up ([Secrets Manager runbook](secrets-manager.md), [rebuild server, step 4](rebuild-server.md#4-two-apps-in-project-grontlys-environment-production)). Below, `<domain>` is the product domain you send from and `<app host>` is the host of `PROD_APP_URL` (today `grontlys.haugestol.com`).

## 1. The Mailjet account and the data processing agreement

1. Sign up at [app.mailjet.com](https://app.mailjet.com) with the company's details. The free plan is enough for resets and invites (about 200 emails a day); #30's digests need a paid plan first.
2. Mailjet's data processing agreement (DPA) is part of its terms of use, so accepting the terms accepts it. Save a copy of the version in force ([mailjet.com/legal/dpa](https://www.mailjet.com/legal/dpa/)) as a PDF, with the date you signed up, beside your other processor agreements. Want a countersigned copy? Ask privacy@mailjet.com.
3. Mailjet becomes a sub processor: it holds each recipient's address, the email itself and its delivery log for its own retention period. #35 adds it to the privacy page.

## 2. The sending domain: SPF, DKIM and DMARC

1. In Mailjet, open the account settings, **Senders & Domains**, and add `<domain>`. Mailjet asks you to prove you own it with a TXT record (or a file on the domain). Add that record at your DNS host and wait until Mailjet shows the domain as verified.
2. On the same page, open the SPF and DKIM setup for `<domain>`. Add both records exactly as Mailjet shows them:

   | Type | Name | Value |
   |---|---|---|
   | TXT | `<domain>` | `v=spf1 include:spf.mailjet.com ~all` |
   | TXT | `mailjet._domainkey.<domain>` | the `k=rsa; p=…` key Mailjet shows |

   A domain may hold only one SPF record. If `<domain>` already has a `v=spf1` record, add `include:spf.mailjet.com` to it instead of adding a second one, or SPF fails for everything.
3. Add DMARC, with reports to a mailbox you read on `<domain>`:

   | Type | Name | Value |
   |---|---|---|
   | TXT | `_dmarc.<domain>` | `v=DMARC1; p=quarantine; rua=mailto:dmarc@<domain>` |

   Mailjet sends bounces through its own domain, so our mail never passes SPF alignment. DMARC passes on DKIM alone. That is fine, but it means a broken DKIM record sends every email to spam (`p=quarantine`).
4. Check from your machine (DNS can take up to an hour):

   ```bash
   dig +short TXT <domain> | grep spf1
   dig +short TXT mailjet._domainkey.<domain>
   dig +short TXT _dmarc.<domain>
   ```

   Then wait until Mailjet shows SPF and DKIM as valid for the domain.
5. Later, once a few weeks of `rua` reports show only passing mail, you may move DMARC to `p=reject` (spec 0009, Follow-up).

## 3. Tracking off for the whole account

The worker already turns open and click tracking off on every message (AC-4), so Mailjet never rewrites our links or adds a pixel. Turn it off for the account as well, so a later sender cannot switch it back on by mistake:

1. In Mailjet, open **Account**, **Tracking**, and set both open tracking and click tracking to **Disabled**. Only the main account can change this; it covers every API key and takes up to 10 minutes.

## 4. The secrets

Make the API key and a webhook secret, and store everything in the Secrets Manager project `gront-lys` with the `PROD_` prefix ([Add a secret](secrets-manager.md#add-a-secret), steps 1 and 2 only: the Coolify sync finds secrets by key, so `.env.schema` needs no change).

1. In Mailjet, open **Account**, **API Key Management**, and copy the main API key and its secret key.
2. Make the webhook secret on your machine. It must be 32 characters or more (the web app refuses to boot with less), and hex keeps it safe inside a URL:

   ```bash
   openssl rand -hex 32
   ```

3. Store these keys:

   | Key | Value | Goes to |
   |---|---|---|
   | `PROD_EMAIL_FROM` | `Grønt Lys <ikke-svar@<domain>>` (exactly this shape; anything else stops the worker at boot) | worker |
   | `PROD_MAILJET_API_KEY` | the API key | worker |
   | `PROD_MAILJET_API_SECRET` | the secret key | worker |
   | `PROD_MAILJET_WEBHOOK_SECRET` | the hex string from step 2 | web |

   Do not change `PROD_EMAIL_TRANSPORT` yet; that is step 6.

## 5. The event callback

Mailjet tells us what happened to each email by calling `POST https://<app host>/api/email/events`. It signs nothing, so the URL carries basic auth with the webhook secret: user `mailjet`, password the secret. The route answers 404 until the web app has the secret (step 6), so set the callback now and expect it to start working after the deploy.

Set one callback for each of the four events the app reads (`sent`, `bounce`, `blocked`, `spam`) with Mailjet's API. It reads every value from Secrets Manager and prints only the ids, never the URL:

```bash
export BWS_ACCESS_TOKEN="$(secret-tool lookup service bws account gront-lys)"
project_id="$(bws project list -o json | jq -r '.[] | select(.name == "gront-lys") | .id')"
secrets="$(bws secret list "$project_id" -o json)"
get() { jq -r --arg k "$1" '.[] | select(.key == $k) | .value' <<<"$secrets"; }
auth="$(get PROD_MAILJET_API_KEY):$(get PROD_MAILJET_API_SECRET)"
url="https://mailjet:$(get PROD_MAILJET_WEBHOOK_SECRET)@$(get PROD_APP_URL | sed 's#^https://##; s#/$##')/api/email/events"
for event in sent bounce blocked spam; do
  jq -n --arg e "$event" --arg u "$url" '{EventType: $e, Url: $u, Version: 2}' |
    curl -sS --fail-with-body -u "$auth" -H 'content-type: application/json' -d @- \
      https://api.mailjet.com/v3/REST/eventcallbackurl |
    jq -c '.Data[] | {ID, EventType, Version}'
done
```

`curl -u` puts the API pair on the command line for that one call, the same trade off as [`coolify context add`](rebuild-server.md#4-two-apps-in-project-grontlys-environment-production): fine on a machine only you use. A callback that already exists for an event answers an error; list them with `curl -sS -u "$auth" https://api.mailjet.com/v3/REST/eventcallbackurl | jq -c '.Data[] | {ID, EventType, Version}'` and change one with `PUT …/eventcallbackurl/<ID>`.

Leave `open`, `click` and `unsub` without a callback: the route ignores them, and tracking is off anyway. You can also see and edit the callbacks in Mailjet under **Account**, **Event tracking**.

What the app expects from Mailjet, checked against its docs while building (spec 0009, milestones 4 and 5):

- **Grouped events.** `Version: 2` sends events in arrays; version 1 sends one per call. The route takes both.
- **Retries.** Mailjet wants a 200. On anything else it tries again every 30 seconds for up to 24 hours. The route answers 500 only when the database or something unexpected failed, and applying a batch twice is harmless (AC-6).
- **The message id.** `MessageID` is a number larger than JavaScript can hold exactly. The route reads it from the raw JSON text, so it matches the `provider_message_id` the worker stored. Do not replace that parser with a plain `JSON.parse` (`apps/web/src/features/email/events.ts`).
- **Send errors.** Mailjet's Send API v3.1 documents no message error codes for a rate or daily cap; its limits answer HTTP 429, which the worker retries (up to 5 attempts in all). If Mailjet ever adds such a code, add it to `retryableMessageCodes` in `apps/worker/src/email/mailjet.ts`.

## 6. Switch production to Mailjet

1. Set `PROD_EMAIL_TRANSPORT` to `mailjet` in Secrets Manager.
2. Sync and redeploy both apps:

   ```bash
   pnpm secrets:coolify
   ```

   With the transport on `mailjet`, the script also sends `EMAIL_FROM`, `MAILJET_API_KEY` and `MAILJET_API_SECRET` to the worker and `MAILJET_WEBHOOK_SECRET` to the web app, and stops before syncing anything if one is missing.
3. Check that both apps came up. A missing or malformed value stops the app at boot with `Invalid environment:` in its Coolify log, naming the key.
4. Check that the events route is live and guarded. A request with no password must answer 401 (a 404 means the web app has no secret):

   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' -X POST https://<app host>/api/email/events
   ```

## 7. The live checks

These are the checks spec 0009 owes until real mail flows ([verify.md](../specs/0009-transactional-email/verify.md), *Live*). Each status shows in the Neon SQL editor on `prod`:

```sql
select template, status, fail_reason, bounce_hard, problem, sent_at, delivered_at
from email_delivery order by queued_at desc limit 5;
```

1. **Gmail.** Sign out, ask for a password reset for your own admin account (use a Gmail address, or one that forwards to Gmail). Expect the email in the inbox, not spam, within a minute. In Gmail, **Show original** must say `SPF: PASS`, `DKIM: PASS` with domain `<domain>`, and `DMARC: PASS`. The row goes `sent`, then `delivered` once Mailjet's `sent` event arrives. That event proves the callback, the basic auth and the `MessageID` match together.
2. **Outlook and the admin status words.** Create a test school in `/admin` (for example "Testskole e-post", with any agreement date) and invite a leader at an Outlook or Hotmail address you own with **Send invitasjon på e-post**. Expect the email in the Outlook inbox, not junk, naming the school; the school page shows "E-post sendt", then "E-post levert". Do not accept it.
3. **A bounce.** Mailjet has no bounce test address, so use a mailbox that does not exist: on the test school, **Trekk tilbake**, then invite again with **Send invitasjon på e-post** to a made up address on a domain that rejects unknown mailboxes (for example `ingen-slik-person-<random>@gmail.com`). Expect the row to end `bounced` with `bounce_hard` true and a `problem` code, and the school page to show "E-posten kom ikke fram". Then **Trekk tilbake**, and **Avslutt skolen** on the test school. Closing is final, so it stays in the list as "Avsluttet". Each invite also made an account with no password for its address (spec 0008). Nobody can sign in to one; they stay until #44 brings account deletion.
4. **Privacy.** In Coolify's logs for both apps around these checks, the email lines carry delivery ids, templates and codes only: no `@`, no subject, no link. In Sentry, nothing new from these checks (a bounce sends no Sentry event).

Tick each step in verify.md as it passes.

## Watching it after go live

- **Sentry errors** tagged `provider_rejected` or `attempts_exhausted` mean Mailjet refused a message or kept failing for 5 attempts. The tags hold the delivery id and template; look the row up by that id. A run of them usually means the domain lost its verification or the API key changed.
- **A Sentry warning for a complaint** (`spam`) means someone marked our email as spam. One is noise; several in a week deserve a look at what we send.
- **Rows stuck in `sent`** for more than an hour mean events are not arriving: check the callbacks (step 5), and that `curl` from step 6 still answers 401.
- **The daily cap.** On the free plan Mailjet answers 429 past about 200 emails a day; the worker retries, then ends the row `attempts_exhausted`.

## Change a secret

- **Webhook secret leaked or due for a change:** make a new one (step 4), store it, run `pnpm secrets:coolify`, then update the four callbacks with the new URL (`PUT https://api.mailjet.com/v3/REST/eventcallbackurl/<ID>` with `{"Url": …}`). Between the deploy and the update Mailjet gets 401 and keeps retrying, so nothing is lost if you finish within 24 hours. A leaked secret lets someone mislabel delivery rows, never send mail or read data.
- **API key:** make a new key in Mailjet, store both halves, run `pnpm secrets:coolify`, then delete the old key in Mailjet.

## Turn email off again

Set `PROD_EMAIL_TRANSPORT` to `disabled` and run `pnpm secrets:coolify`. New emails end `failed` with `transport_disabled` and the admin pages say to copy a link instead. The Mailjet keys stay in Coolify, unused; the events route keeps taking late events for mail already sent.
