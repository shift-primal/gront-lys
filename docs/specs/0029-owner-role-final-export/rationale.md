# 0029. Rationale: owner representative and the final export

## Context

A school's data is reachable only through a member, and in a closed school only through its last active faglig leder (spec [0002](../0002-data-model-tenancy/index.md) AC-18). A leader who left before closing, died, or fell out with the owner leaves the school locked until the purge 31 December of the fifth year (spec [0024](../0024-redaction-retention/index.md)). The owner, who carries the overall responsibility (tof § 5-3 (9)) and owes Statens vegvesen documents (§ 5-11 (5)), has no login at all. And GDPR art. 28 (3) g gives the school, as controller, the choice between return and deletion at the end of the service; today it gets neither a copy nor an early deletion.

Inside a running school, the faglig leder sees every case, including one about themselves (spec [0004](../0004-permission-model/index.md), "until the Owner role"). A teacher with a concern about the leader has no route in the tool that bypasses the leader, which is what arbeidsmiljøloven § 2 A-2 expects of an employer's reporting routine.

The work touches the permission model (a new reader of closed schools, a new case audience), provisioning (a second person support can invite), retention (an early purge), and email. It is an after launch issue, but it must ship before the first real school closes.

## Options considered

### Who the owner is in the data

**Option A: a marker on `member` (chosen).** `owner_rep` beside the role. Pros: one account keeps one member row per school (`member_one_per_account`), so an owner who also teaches or leads keeps their teacher card; every existing rule about roles stays. Cons: a person who does no other work at the school needs a base role, and `office` is the closest; the people page has to show "Eier" beside it.

**Option B: a fifth role `owner`.** Pros: clear in lists. Cons: an owner who is also the faglig leder or a teacher would need two member rows, which the schema forbids, or would lose their teacher card; every role table and test grows a column.

**Option C: a table `owner_representative` with periods**, like `deputy_area_assignment`. Pros: history of who held it. Cons: another table in RLS, the purge order and the export, for history the `platform_event` rows already keep.

### Who appoints the owner representative

**Support from `/admin` (chosen).** The owner is the party to the contract and the processing agreement (`dpa_signed_by` is often the same person). If the faglig leder appointed or removed them, the leader would control who reads complaints about the leader. Cost: support does one more step at onboarding, and the platform role gets a narrow write on `member`.

**The faglig leder from the people page.** Less work for support, but it defeats the reporting route.

### How the export is built

**Streamed per request from the web app (chosen).** One read only transaction under the downloader's own rights, then the ZIP is compressed in memory and streamed. Pros: nothing is stored, so no new bucket, expiry or cleanup holds personal data; RLS decides what goes in. Cons: the web process holds a school's rows in memory during one export (small at driving school volume: a few MB of rows, plus PDFs read after the commit); a very slow client keeps the request open.

**A worker job writing to object storage, with an emailed link.** Pros: no long request. Cons: a stored copy of every record in a new bucket, signed links, expiry and deletion, and a stored file that outlives a purge request unless cleaned.

**JSON only, PDF only, or both.** PDF only is weak as "return" (the faglig leder agent: "alle personopplysninger", and a machine readable copy is the usual benchmark). PDFs of every case would need #145's pipeline first. So: JSON for everything now, the archived PDFs byte for byte once #145 exists, and the app itself as the readable view for five years.

**The ZIP library.** `fflate` (pure JavaScript, no dependencies, streaming zip) over `archiver` (older, Node streams, more dependencies) and `yazl` (fine, less maintained).

### When the export exists

**Only in a closed school (chosen).** Closing is when the controller needs the copy, and the school stays readable for five years, so nothing is lost by waiting. A full download while the school runs would let a leaving leader take everything, health data included, with no one else's say.

**Any time, for the leader and the owner representative.** Useful for a school moving to another tool, but the same result comes from closing first. Left for later if a school asks.

### Deleting early

**The owner representative, with a seven day undo (chosen).** Art. 28 (3) g makes deletion the controller's choice; the owner acts for the controller, the faglig leder does not. A purge cannot be undone, so the request waits seven days and the nightly job reuses the existing purge.

**Not offered.** Simpler, but the school's only choice would be return, and the data would sit five years against its wish.

### Cases about the faglig leder

**A new audience `owner_rep` on deviations (chosen).** Visibility stays in `app_case_visible`, leading in `isCaseLeader`, so every list, count and log follows without new filters. The deviation flow already has everything a concern needs (statements, assessment, conclusion, sharing with an affected person).

**A separate "varsling" form outside the case model.** Its own visibility rules, timeline and inbox, which spec 0020 and spec 0026 already rejected for meetings and hospitering.

## Rationale

The marker on `member` is the smallest change that keeps every existing role rule true and lets the owner be anyone, including the faglig leder in a one person school. Putting the marker in support's hands, and refusing the leader any change to that member's row in core and in `member_app_guard`, is what makes the reporting route trustworthy: a leader under suspicion cannot remove the person reading the report.

In a closed school the owner representative reads as the leader does, and more (every case), because they act for the controller and may be the only one left. That reuses the leader's read rules through one function swap in the SELECT policies, rather than a second set of policies. The faglig leder keeps their closed school access, but never gains the owner cases, so the export each of them downloads is exactly what they may read: the export runs on the app role and RLS, never on a role that bypasses it.

The export is streamed rather than stored because a stored copy is one more place personal data lives, and the five year read only window means nobody needs an export to survive a session. Deleting early is a request with an undo rather than a button that purges, because the purge is the one irreversible step in the product.

## Legal notes from the faglig leder agent (2026-10-21)

Sources: `docs/legal/` (tof, gdpr.md), spec 0024's rationale, `docs/privacy/records-of-processing.md`. The agent fetched arbeidsmiljøloven chapter 2 A from Lovdata because the library lacks it; it belongs in `docs/legal/`.

- **Owner**: "eieren" is undefined in the regulation; the legal person holding the approval (§ 5-2 (2)) in practice, acting through its daglig leder or board. No rule gives the owner access to, or oversight of, the leader's guidance and control records. A way in is a product choice.
- **Closing**: § 5-3 (6) requires an immediate notice; § 5-5 (4) and § 5-6 (4) keep two records five years regardless of closing, naming no holder (in practice the owner or the estate; a lawyer should confirm). § 6-6 (2) sets no period.
- **Sale**: only the notice under § 5-3 (6); nothing on moving records. A transfer to a new owner is between controllers and needs its own legal basis.
- **Concerns about the leader**: not regulated in the driving school rules. aml § 2 A-2 (1) (internal reporting to the employer or its representative), § 2 A-2 (2) (always to a public authority), § 2 A-6 (1) (routines at five or more employees). A lawyer should confirm whether teachers are employees, who the employer is, and whether the tool may be the routine.
- **Art. 28 (3) g**: deletion or return at the controller's choice, of all personal data; no format set; offer machine readable plus PDFs, and offer deletion. Whether § 5-5 (4) binds the processor is for a lawyer.
- **§ 5-11 (5)**: the signed printout names the faglig leder with no fallback; § 5-12 (8) lets Statens vegvesen set a deadline for winding up a school with no leader. Do not promise a printout signed by the leader after closing; date the export. Ask Statens vegvesen whether the owner may sign.

## Cross check (another model, 2026-10-21)

A read only review against the code found gaps the first draft left to the builder; each is now settled in `index.md`:

- Core hides sections, notes and people from non leaders, so the closed school rule needed a core notion too (`readsAsLeader`, AC-8), not only `can` and SQL.
- The closed school transaction is read only, so the export's rate limit runs in its own transaction; only the download route takes the window, and the event is written after the ZIP is built (AC-12). The download is a POST fetched by the page, so errors show as toasts and a cross site page cannot start it.
- `can` checks the role directly for redaction, audience and class changes and for the default owner at create, so the owner cases need explicit branches (AC-20, AC-22). The audience is named `owner_rep`, since `owner` already means the case owner in `inAudience`.
- Leak paths to the leader closed: the case owner no longer grants sight of an `owner_rep` case, owner changes may only name the owner representative, the leader may only be added as `affected`, nothing spawns from one, and archived PDFs must be scoped (AC-14, AC-19, AC-21 to AC-23).
- The export needs column lists from the app role's grants, a school file, date formats, table labels and a checksum format (AC-13).
- The owner representative now needs two factor, and support can reset it (AC-10).
- Smaller: lock then read for the invite error codes, no reuse of old rows, notice recipients read before closing, the reminder keyed to the retention date only, `>=` for the seven days, the Logg words for the new kinds.
