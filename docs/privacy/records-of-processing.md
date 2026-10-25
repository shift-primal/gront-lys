# Records of processing (GDPR art. 30)

Grønt Lys's record of processing activities: as controller for accounts (art. 30 (1)), and as processor for the schools (art. 30 (2)). The periods are the ones the code enforces and the public pages state ([spec 0027](../specs/0027-public-pages/index.md), AC-6); change all three together. Hand this to Datatilsynet on request (art. 30 (4)).

Kasper kept the five year periods without a lawyer ([#120](https://github.com/shift-primal/gront-lys-app/issues/120#issuecomment-6327213540)); a lawyer reads them once schools pay ([#196](https://github.com/shift-primal/gront-lys-app/issues/196)). The health certificate delivery date was dropped on 2026-10-21 ([spec 0023](../specs/0023-approval-period-etterutdanning/index.md), AC-17) rather than settle whether it is art. 9 data. The operator's name, org number and contact are filled in with the public pages (`apps/web/src/features/public/operator.ts`, [#258](https://github.com/shift-primal/gront-lys-app/issues/258)).

## Controller: accounts (art. 30 (1))

| Field | Entry |
|---|---|
| Controller | The operator of Grønt Lys (name, org number and contact: not filled in yet). No data protection officer appointed. |
| Purposes | Signing people in and keeping accounts safe; sending the email a person asks for or needs (invites, password reset, confirming a new address); detecting and stopping abuse (throttling, security events); fixing the problems people report themselves and answering them when they ask ([spec 0031](../specs/0031-report-a-problem/index.md)). Basis for all four: legitimate interest, art. 6 (1) (f) (recital 49); not (b), since the contract is with the school, not the person. |
| People | Everyone with an account: school staff and the operator's system admins. |
| Data | Name, email address, password hash, two factor secret and recovery codes (encrypted), sessions with IP address and browser, account security events with IP address and browser, email delivery status (no address, subject or body), the last school opened, and a problem report the person sends themselves (its text, the page path, the open school, their role and account id, and their address only when they ask for a reply). |
| Recipients | The processors below. The Pwned Passwords check (Have I Been Pwned) gets the first five characters of a SHA-1 hash of a new password, never the password or the email. |
| Transfers | Stored in the EU, but Neon (contracted through Databricks, Inc.), Railway, Sentry and Cloudflare are US companies, so the data can be reached from the US (EDPB Guidelines 05/2021). Basis: the EU–US Data Privacy Framework (art. 45, in the EEA since JCD 169/2024), each certified by its own statement, with the 2021 SCCs in each DPA as fallback (art. 46 (2) (c)). Backups are encrypted with our key before they reach Cloudflare. Mailjet is an EU company: no transfer. |
| Deletion | Account: while it exists, deleted by hand on request until [#137](https://github.com/shift-primal/gront-lys-app/issues/137). Session: at sign out, or 7 days without use. Remembered browser: 30 days. Account security events: IP address and browser cleared after 90 days, the event deleted after one year. Email delivery rows: 90 days. A queued email holds the address in the job until sent, at most 7 days after a failed send. Sign in throttling rows with the IP: 1 day. Password reset links: 1 hour. Invite links: valid 7 days, hash and expiry cleared 30 days after expiry. Problem reports: at Sentry for its event retention, at most 90 days, deleted there by hand on request; never in our database or logs. Backups: 35 days. Neon's own restore history: up to 7 days (Launch plan). |
| Security | See *Security* below. |

## Processor: the schools' records (art. 30 (2))

| Field | Entry |
|---|---|
| Processor | The operator of Grønt Lys (as above). |
| Controllers | Each school with a recorded processing agreement (`school.dpa_signed_on`, `dpa_version`, `dpa_signed_by`); the admin area lists them. |
| Processing | Storing, showing, changing and deleting what the school records: people and roles, teacher cards (employment, classes, approvals, competences, etterutdanning), deviations, follow ups, TEA deviations (the school's elevnummer, never a name), meetings with minutes and decisions, the annual plan with its executions, the change notice to Statens vegvesen ([spec 0038](../specs/0038-change-notice-svv/index.md): a copy of the school as Statens vegvesen last heard it, by ids, class codes and the school's own name, org number and place of business, which for a sole proprietorship (ENK) can be personal data; and the changes the faglig leder adds or marks as not to be reported, with free text that asks for no personal data), and the school log. Sending email for the school (invites, resets, and a notice to the faglig leder when someone else reports an avvik or a TEA avvik, carrying only its kind, reference and deadline, [spec 0037](../specs/0037-new-case-email/index.md)). Nightly backups. A problem report a user sends ([spec 0031](../specs/0031-report-a-problem/index.md)) may carry what they type about the school's records, though the form asks them to leave students out; it goes to Sentry, already a listed sub processor. Text typed into a school form but not saved yet is kept as a draft in the person's own browser ([spec 0040](../specs/0040-form-drafts/index.md)), never sent to us. |
| Disclosures | On the school's instruction, its faglig leder downloads dated printouts to hand to Statens vegvesen at a tilsyn: the annual plan with its executions and changes, one avvik or TEA avvik (its internal notes only when ticked), and the approvals matrix ([spec 0036](../specs/0036-tilsyn-printouts/index.md)). The school's basis for handing them over is art. 6 (1) c (tof § 5-11 (5), § 6-6 (2)). Grønt Lys builds each PDF on request and never stores it; the page warns that it may hold personal data. |
| Transfers | As for accounts. |
| Deletion | While the school runs: kept. A person who left: name and login removed after 31 December of the fifth year after deactivation (`retention` task, spec 0024). A closed school: read only for its last faglig leder, then deleted with everything it recorded after 31 December of the fifth year after closing (`retention` task). School log entries: changes and printouts (spec 0036) deleted at five years old, and so are change notice letters, except each school's newest one, which is kept while the school exists (spec 0038); reads (opening the school, the log or a teacher card) at one year (`prune_audit_log`, spec 0016); case events follow the case. Backups: 35 days. Neon's own restore history: up to 7 days. A form draft in the browser: until it is saved or cancelled, at sign out, and at most 24 hours. The five years follow tof § 5-5 (4) by analogy (it covers the student register); for the rest it is a product choice. |
| Security | See *Security* below. |

## Processors used

| Processor | Does | Where |
|---|---|---|
| Neon (US) | The database | AWS Frankfurt, Germany (EU) |
| Railway (US) | Runs the web and worker servers, holds their redacted logs | EU West, Amsterdam, the Netherlands |
| Sentry (US) | Error reports, stack traces only, no personal data; and the problem reports people send themselves (User Feedback) | EU data region, Germany (the DSN's ingest host is `ingest.de.sentry.io`) |
| Mailjet (France) | Sends email | EU |
| Cloudflare (US) | The encrypted nightly backups (R2) | EU jurisdiction |

Not yet checked: how long Mailjet keeps sent messages and their logs (it keeps statistics 13 months on paid plans); ask legal@mailjet.com for its DPA.

## Activities

### Nightly backup

| Field | Entry |
|---|---|
| Activity | Nightly encrypted backup of the production database |
| Purpose | Restoring the service and its data after loss or damage (art. 32 (1) (c)) |
| Data | Everything in the production database: the schools' and their people's data, and the accounts |
| Where | Cloudflare, Inc., R2 bucket in the EU jurisdiction; stored in the EU |
| Kept | 35 days, then deleted by the bucket's expiry rule |
| Security | Encrypted with age before it leaves Railway; only the product owner holds the private key; a 35 day bucket lock against deletion and overwrite; a token that reaches only this bucket's objects ([runbook](../runbooks/backups.md)) |

## Security (art. 32, in general terms)

- Everything is stored and processed in the EU, over encrypted connections, the database included (`sslmode=verify-full`).
- Each school's rows are kept apart by row level security in the database; the app's role cannot switch it off (spec 0002).
- Two factor sign in is required for the faglig leder and system admins (spec 0014); sensitive actions ask for it again.
- Logs go through a redacting logger and Sentry gets stack traces only, so neither holds personal data. The one exception is a problem report a person writes and sends themselves; the form asks them to leave out anything about students.
- Backups are encrypted before they leave the server and locked against deletion for 35 days.
