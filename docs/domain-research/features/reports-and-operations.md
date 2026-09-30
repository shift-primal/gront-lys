# Features: Reports and operations

Evidence for the inspector, and running the school's setup.

## Reports

The faglig leder must give Statens vegvesen the information it needs about the school (tof § 6-6 (1) i), and on request a dated printout of electronic records signed by the faglig leder (§ 5-11 (5)).

### F-063 Report catalogue with live preview · first release
**Job:** pull the evidence an inspector or owner asks for.
**What Grønt Lys does:** pick a report type (fixed routines done, vehicle report, teacher overview, TEA deviations, general deviations, follow ups, annual plan, leader deviations, and more), a period (custom, last month, last quarter, last year) and an owner. A live preview shows the report without saving it. Each type explains what it includes and which date the period filters on, and lists its sources in plain words with the template version. Other pages link here with the type and dates filled in.
**Rules:** official exports are PDF only. The faglig leder and deputy leads can generate reports.

### F-064 Archived official PDF · first release
**Job:** freeze a report as evidence.
**What Grønt Lys does:** generates a PDF with document metadata and a checksum, keeps it in an archive, and can mark it official. The archive list shows who generated each PDF and its checksum, and any PDF can be checked against the archive.

### F-065 Inspection package · next
**Job:** hand the inspector one tidy document.
**What Grønt Lys does:** the leader picks official reports that are already archived, and gets one PDF with a table of contents. A standard package (annual plan, hospitering, deviations, routines, coverage) is one click. If no report is marked official yet, the empty state says so and links to the catalogue.
**Rules:** the package gives no outside access; the school sends it itself. Whether inspectors should get their own read access is an open question (F-091).

## Operations and administration

### F-066 Backup and restore · later
**Job:** keep a copy of the school's data and recover it.
**What Grønt Lys does:** open. The choice between a download the leader keeps, encrypted backups on the server, or both is an [open design question](../index.md#open-design-questions). At least: a downloaded file is encrypted with a passphrase, and every download is logged in the audit log. A restore shows a preview first and warns that it overwrites the school's current data.
**Rules:** the student register's own monthly backup (tof § 5-5 (3)) is a separate duty, tracked as a routine (F-018).

### F-067 Audit log · first release
**Job:** show who did what, for security and for inspectors.
**What Grønt Lys does:** time, actor (by name), role, action, object (linked), result and correlation ID, with filters for each and export of a selection to PDF.
**Rules:** it also logs reads of sensitive lists, and it shows when a system administrator has been in a support session at the school. Entries are kept five years (a product choice).

### F-068 Office staff accounts · first release
**Job:** give office staff access.
**What Grønt Lys does:** one people page with a role filter covers teachers and office staff. Create an office user with name and email; deactivate, reset password, reset two factor.
**Rules:** if the email already belongs to an account (for example a teacher at another school), the person is added without a new account (F-080).

### F-069 Personal data access and deletion · next
**Job:** meet the GDPR rights of access and erasure (articles 15 and 17).
**What Grønt Lys does:** one row per person at this school, with their memberships listed. Download everything held about the person, or preview what a deletion does: which rows are deleted, and which school owned records stay but are anonymised. Deleting needs a typed confirmation and step up (F-079).
**Rules:**
- Scoped to this school only; data held by another school is never shown or deleted here.
- Records the school must keep by law stay, anonymised (GDPR art. 17 (3) b; see [docs/legal/index.md](../../legal/index.md#personal-data)).
- The one month deadline to answer is shown clearly, and access can't be refused on the grounds that the school owns the data.

### F-070 School information · first release
**Job:** keep the school's legal identity current.
**What Grønt Lys does:** display name, legal name, organisation number (with a confirmation when it changes), sub unit number, approval reference, website, owner, ownership type, owner contact, ownership date, the faglig leder's contact details, and billing and visiting addresses. Sections save one at a time.
**Rules:** the faglig leder is the school's contact person towards Statens vegvesen (tof § 6-6 (1) h). Changes the authority must hear about go on the change notice (F-072).

### F-071 Teaching offer and class coverage · first release
**Job:** decide which classes the school offers and see whether each is lawfully covered.
**What Grønt Lys does:** part of the compliance readiness board (F-088). The leader ticks the classes the school offers. Each class shows its state (ready, offered but something is missing, can't be offered now), who covers it (the faglig leder, or the deputy lead for that area), teachers registered for it who don't count for cover, who could cover it, and the date the leader saw it on the school's approved offer in TEA.
**Rules:**
- A class is ready only when it has internal cover and the leader has confirmed it on the school's approved offer in TEA. The school's own record of what it offers is not enough on its own.
- The school may not teach a class that neither the faglig leder nor a faglig medansvarlig is qualified for (tof § 6-6 (1) j).
- Removing a class needs a reason and an effective date.

### F-072 Change notice to Statens vegvesen · next
**Job:** tell the authority about reportable changes.
**What Grønt Lys does:** collects changes as they happen (classes added or removed, deputy leads taking on or leaving an area, leader changes) and produces a ready letter as a PDF. The school sends it from its own address, then records it as sent with a date, and can record a reply. Pending changes show on the readiness board.
**Rules:** the school sends the letter itself, so it owns its correspondence. A reply isn't needed for a class to be ready. The deadlines for each kind of notice are in [docs/legal/index.md](../../legal/index.md#notices-to-statens-vegvesen-change-notice-38).

### F-073 Teacher accounts · first release
**Job:** add a teacher and manage their login.
**What Grønt Lys does:** "Add teacher" on the teacher list (F-030): name and email, then an offer to start onboarding (F-040). Rows show name, email, role, deputy lead area and status, with open card, reset password, reset two factor and deactivate.
**Rules:** a new person is always added as a teacher; the deputy lead role is set later on the card, after authorisation is confirmed (F-033). An existing account from another school is linked, not duplicated (F-080).

### F-074 Source based assistant · later
**Job:** answer professional questions from trusted sources.
**What Grønt Lys does:** open. If built, every answer shows its sources (for example [docs/legal/](../../legal/index.md)), and personal data is removed before a question leaves the app.
**Rules:** warn the user not to type names or personal data.
