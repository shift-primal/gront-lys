# Domain research: the faglig leder

Every Norwegian driving school must have a *faglig leder*, the professional lead who answers for the school following the rules (trafikkopplæringsforskriften § 6-6 (1)). Grønt Lys is a compliance cockpit for that person. This file describes the domain, the people in it, what they must document, and what Grønt Lys does about it. The law itself lives in [docs/legal/](../legal/index.md); cite it from there, never from this file.

**Feature IDs:** `F-001` to `F-091` are this research's own catalogue. Scope and specs point into it.

## What the faglig leder does

The faglig leder's duties are listed in tof § 6-6 (1), letters a to k. In practice the job is:

- **Guide and check every teacher**, in every stage and course they teach (letter c). This needs a yearly plan and written documentation of what was done, with a date and concrete content (tof § 6-6 (2)). Statens vegvesen expects the faglig leder to do it in person ([statens-vegvesen.md](../legal/statens-vegvesen.md)).
- **Make sure only qualified staff teach** (letter f), and that the school teaches no class that neither the faglig leder nor a faglig medansvarlig is qualified for (letter j, (5)).
- **Keep the teaching plan** made, carried out and maintained (letter b).
- **See that mandatory training is reported** to TSK-registeret, within four days of it being done (letter k, § 7-6 (1)).
- **Be the school's contact person** towards Statens vegvesen, and give it the information it needs (letters h and i).
- **Evaluate the teaching** and see that teachers get the professional development they need (letters d and e).

Beyond the law, a well run school keeps its own records: deviations, follow ups, meetings, fixed routines. These are the school's choices, and Grønt Lys presents them that way (see [Not in the law](../legal/index.md#not-in-the-law)).

What an inspector (tilsyn) wants to see is a record that shows the rules were followed: the plan, the guidance and control that was done, who may teach what, and what happened when something went wrong.

## Words

| Term | Plain meaning |
|------|---------------|
| Faglig leder (FL) | The school's legally responsible professional lead. The main user. |
| Faglig medansvarlig (FMA) | A deputy lead who covers one defined area: MC (A1, A2, A), AM146 (moped), or Traktor (T). One holder per area. |
| Lærer | Driving teacher. |
| Kontor | Office staff. An administrative role with no professional decision power. |
| Hospitering | Observation of a lesson, either by a colleague or as the leader's spot check. Not a word from the law; it supports guidance and control. |
| Årsplan | The yearly plan for the guidance and control of each teacher. |
| Tiltak / oppfølging | A follow up action with an owner and a deadline. |
| Avvik | A deviation. Three kinds: TEA deviations (training registered wrong in TSK-registeret), general deviations (incidents, broken routines), and leader deviations (the leader missed a deadline). |
| Statens vegvesen (SVV) | The Norwegian road authority. It approves teachers and schools. |
| TSK / TEA | TSK-registeret is the register where the school reports completed mandatory training. Statens vegvesen calls it TEA, and so do schools ([statens-vegvesen.md](../legal/statens-vegvesen.md)). |
| Tilsyn | Inspection by the authority. |
| Årshjul | "Year wheel", an annual calendar of everything due. |

## Feature catalogue

Details for each feature live in the area files under [features/](features/).

| ID | Feature | Area | Phase |
|----|---------|------|-------|
| F-001 | Navigation and area pages | [Shell](features/shell.md) | first release |
| F-002 | Page header with school and role | [Shell](features/shell.md) | first release |
| F-003 | Account menu | [Shell](features/shell.md) | first release |
| F-004 | Report a problem | [Shell](features/shell.md) | next |
| F-005 | Inbox summary line | [Daily](features/daily.md) | first release |
| F-006 | Quick create | [Daily](features/daily.md) | first release |
| F-007 | School check | [Daily](features/daily.md) | first release |
| F-008 | Counts by pressure | [Daily](features/daily.md) | first release |
| F-009 | Role shortcut cards | [Daily](features/daily.md) | left out |
| F-010 | New since last visit | [Daily](features/daily.md) | first release |
| F-011 | Upcoming agenda | [Daily](features/daily.md) | first release |
| F-012 | Prioritised work queue | [Daily](features/daily.md) | first release |
| F-013 | Module customiser | [Daily](features/daily.md) | left out |
| F-014 | Year wheel | [Daily](features/daily.md) | next |
| F-015 | Separate work list page | [Daily](features/daily.md) | left out |
| F-016 | Notifications | [Daily](features/daily.md) | first release |
| F-017 | Notification preferences | [Daily](features/daily.md) | first release |
| F-018 | Fixed routines and attestations | [Daily](features/daily.md) | first release |
| F-019 | Create an annual plan with suggested lines | [Planning](features/planning.md) | first release |
| F-020 | Manage plan lines after the lock date | [Planning](features/planning.md) | first release |
| F-021 | Register a completed guidance or control | [Planning](features/planning.md) | first release |
| F-022 | Close an annual plan | [Planning](features/planning.md) | first release |
| F-023 | Meeting list | [Planning](features/planning.md) | first release |
| F-024 | Create a meeting | [Planning](features/planning.md) | first release |
| F-025 | Meeting record | [Planning](features/planning.md) | first release |
| F-026 | Close, move or cancel a meeting | [Planning](features/planning.md) | first release |
| F-027 | Follow up list | [Planning](features/planning.md) | first release |
| F-028 | Create a follow up | [Planning](features/planning.md) | first release |
| F-029 | Work a follow up | [Planning](features/planning.md) | first release |
| F-030 | Teacher list | [People](features/people.md) | first release |
| F-031 | Teacher card | [People](features/people.md) | first release |
| F-032 | Class authorisations with confirmed control | [People](features/people.md) | first release |
| F-033 | Assign deputy lead areas | [People](features/people.md) | first release |
| F-034 | Teaching toggles for TGK, TIM and first aid | [People](features/people.md) | first release |
| F-035 | Competence records | [People](features/people.md) | first release |
| F-036 | Sick leave periods | [People](features/people.md) | later |
| F-037 | Teacher history timeline | [People](features/people.md) | later |
| F-038 | Approvals matrix | [People](features/people.md) | next |
| F-039 | Onboarding templates | [People](features/people.md) | later |
| F-040 | Start and run onboarding | [People](features/people.md) | later |
| F-041 | Hospitering frequency monitor | [People](features/people.md) | next |
| F-042 | Minimum frequency rules | [People](features/people.md) | next |
| F-043 | Hospitering purpose categories | [People](features/people.md) | next |
| F-044 | Plan a hospitering | [People](features/people.md) | first release |
| F-045 | Hospitering case file | [People](features/people.md) | first release |
| F-046 | Hospitering status flow and spin off cases | [People](features/people.md) | first release |
| F-047 | TEA deviation list | [Quality](features/quality.md) | first release |
| F-048 | Report a TEA deviation | [Quality](features/quality.md) | first release |
| F-049 | Handle a TEA deviation | [Quality](features/quality.md) | first release |
| F-050 | General deviation list | [Quality](features/quality.md) | first release |
| F-051 | Report a general deviation | [Quality](features/quality.md) | first release |
| F-052 | General deviation case file | [Quality](features/quality.md) | first release |
| F-053 | Request anonymous student feedback | [Quality](features/quality.md) | next |
| F-054 | Student feedback cases | [Quality](features/quality.md) | next |
| F-055 | Leader deviation log | [Quality](features/quality.md) | next |
| F-056 | Office reports | [Office and vehicles](features/office-and-vehicles.md) | next |
| F-057 | Handle an office report | [Office and vehicles](features/office-and-vehicles.md) | next |
| F-058 | Vehicle list | [Office and vehicles](features/office-and-vehicles.md) | later |
| F-059 | Create and edit a vehicle | [Office and vehicles](features/office-and-vehicles.md) | later |
| F-060 | Vehicle card and history | [Office and vehicles](features/office-and-vehicles.md) | later |
| F-061 | Operating decision on a critical incident | [Office and vehicles](features/office-and-vehicles.md) | later |
| F-062 | Vehicle actions | [Office and vehicles](features/office-and-vehicles.md) | later |
| F-063 | Report catalogue with live preview | [Reports and operations](features/reports-and-operations.md) | first release |
| F-064 | Archived official PDF | [Reports and operations](features/reports-and-operations.md) | first release |
| F-065 | Inspection package | [Reports and operations](features/reports-and-operations.md) | next |
| F-066 | Backup and restore | [Reports and operations](features/reports-and-operations.md) | later |
| F-067 | Audit log | [Reports and operations](features/reports-and-operations.md) | first release |
| F-068 | Office staff accounts | [Reports and operations](features/reports-and-operations.md) | first release |
| F-069 | Personal data access and deletion | [Reports and operations](features/reports-and-operations.md) | next |
| F-070 | School information | [Reports and operations](features/reports-and-operations.md) | first release |
| F-071 | Teaching offer and class coverage | [Reports and operations](features/reports-and-operations.md) | first release |
| F-072 | Change notice to Statens vegvesen | [Reports and operations](features/reports-and-operations.md) | next |
| F-073 | Teacher accounts | [Reports and operations](features/reports-and-operations.md) | first release |
| F-074 | Source based assistant | [Reports and operations](features/reports-and-operations.md) | later |
| F-075 | Sign in | [Account](features/account.md) | first release |
| F-076 | Change password and email | [Account](features/account.md) | first release |
| F-077 | Two factor sign in | [Account](features/account.md) | first release |
| F-078 | Active sessions | [Account](features/account.md) | first release |
| F-079 | Step up confirmation for sensitive actions | [Account](features/account.md) | first release |
| F-080 | One account across several schools | [Account](features/account.md) | first release |
| F-081 | Historical backfill | [Cross cutting](features/cross-cutting.md) | first release |
| F-082 | Link related cases | [Cross cutting](features/cross-cutting.md) | first release |
| F-083 | Append only history on every case | [Cross cutting](features/cross-cutting.md) | first release |
| F-084 | Safe concurrent editing | [Cross cutting](features/cross-cutting.md) | first release |
| F-085 | One inbox for everything | [Core ideas](features/core-ideas.md) | first release |
| F-086 | Search and command palette | [Core ideas](features/core-ideas.md) | first release |
| F-087 | One case model | [Core ideas](features/core-ideas.md) | first release |
| F-088 | Compliance readiness board | [Core ideas](features/core-ideas.md) | first release |
| F-089 | Guided school setup | [Core ideas](features/core-ideas.md) | next |
| F-090 | Phone capture for teachers and office | [Core ideas](features/core-ideas.md) | next |
| F-091 | Time limited read access for inspectors | [Core ideas](features/core-ideas.md) | later |

Area files: [Shell](features/shell.md) · [Daily](features/daily.md) · [Planning](features/planning.md) · [People](features/people.md) · [Quality](features/quality.md) · [Office and vehicles](features/office-and-vehicles.md) · [Reports and operations](features/reports-and-operations.md) · [Account](features/account.md) · [Cross cutting](features/cross-cutting.md) · [Core ideas](features/core-ideas.md)

More: [Roles and data](roles-and-data.md) · [Workflows](workflows.md)

## The product idea

The faglig leder's work spans many kinds of record: plans, observations, deviations, follow ups, meetings, authorisations, routines. Kept as separate modules, each with its own list, status words and severity scale, they drift apart, and the leader has to check many places to know where they stand. Grønt Lys is built around four ideas instead:

- **One inbox** (F-085): "what needs me today" as one ranked list. Compliance gaps, deadlines, new reports and cases waiting on me, each with the reason it is there and one next action.
- **One case model** (F-087): every kind of case shares one spine (reference, owner, severity, stage, due date, people, links, an append only timeline), so the inbox, reports and search stay simple.
- **One compliance status** (F-088): whether the school is lawfully set up is computed once and shown in one board, and every gap links to the field that fixes it.
- **Phone capture and guided setup** (F-090, F-089): teachers and office staff report incidents and write their part of an observation from a phone, and a new school is led from empty to inspection ready.

Every step lands in an append only history that turns into inspection ready evidence (F-083, F-064).

**First release:** one inbox (F-085), one case model (F-087), compliance readiness board (F-088, which absorbs F-007 and F-071), teacher list and card with class authorisations and confirmed control (F-030 to F-035), annual plan and executions (F-019 to F-022), hospitering case file and status flow (F-044, F-045, F-046), general deviations (F-050, F-051, F-052), TEA deviations (F-047, F-048, F-049), follow ups (F-027, F-028, F-029), meetings (F-023 to F-026), fixed routines and attestations (F-018), link related cases (F-082), append only history (F-083), safe concurrent editing (F-084), archived official PDF reports (F-063, F-064), audit log (F-067), sign in with two factor, sessions and step up (F-075 to F-079), school information and teaching offer (F-070, F-071), teacher and office accounts (F-068, F-073), notifications with grouping (F-016, F-017), search and command palette (F-086), one login across schools (F-080), and historical backfill with bulk import (F-081).

**Next:** inspection package (F-065), change notice to Statens vegvesen (F-072), hospitering frequency rules and categories (F-041, F-042, F-043), approvals matrix (F-038), office reports and handling (F-056, F-057), student feedback (F-053, F-054), leader deviation log (F-055), personal data access and deletion (F-069), year wheel (F-014), phone capture (F-090), guided setup (F-089), report a problem (F-004).

**Later:** vehicles, vehicle actions and critical incident decisions (F-058 to F-062), onboarding templates and flows (F-039, F-040), sick leave periods (F-036), teacher history timeline (F-037), backup and restore (F-066), source based assistant (F-074), inspector read access (F-091).

**Left out:** role shortcut cards (F-009), the module customiser (F-013), and a separate work list page (F-015). The inbox does their job.

## Product principles

- **Calm and legally grounded.** Plain, respectful language. Cite the law where a rule comes from it, and keep long legal text behind a "why?" link instead of in the form.
- **The leader decides.** Checks warn and explain; they never block an action or change data on their own.
- **Records protect, they don't blame.** A leader deviation or a deviation about a teacher is a record that the school follows up, not a judgement of the person. A school that documents its gaps stands stronger at inspection.
- **Privacy guidance where people type.** Every free text field about people reminds the writer to leave out health data, sick leave details and criminal matters.
- **Students by number only.** A student is always a pseudonymous reference, never a name.
- **No health data in free text.** Sick leave is stored as dates only, never a cause or grade.
- **No third party scripts.** No analytics, fonts, chat widgets or trackers from other hosts.

## Open design questions

- A person can work at two schools (F-080). How are data, roles and the audit log kept apart per school while the person keeps one login?
- Does the inbox (F-085) need to update live, for example when office staff file a report, or is a fresh load on each visit enough?
- Which jobs run on a schedule (deadline checks, the four day TSK rule, leader deviations, notification digests, the audit log retention warning), and how does the app show when each last ran? This relates to F-016, F-018, F-049 and F-055.
- How is an archived PDF made tamper evident (checksum, versioning, retention), and how long must evidence be kept? This relates to F-064 and F-065.
- What is the permission model? Four fixed roles plus per area scope for deputy leads, per case visibility, per section edit rights in hospitering, and sensitive office reports hidden from office staff. Rules as data, or rules in code? This relates to F-033, F-045 and F-057.
- Can anything be read from Statens vegvesen automatically (approvals, the school's approved offer), or does Grønt Lys stay a manual mirror with confirmed controls? This relates to F-032, F-038 and F-071.
- Should backups be a file the leader downloads, encrypted backups kept on the server, or both? This relates to F-066.
- How do we send an anonymous student feedback link by email without storing the address, and how do we stop link abuse? This relates to F-053.
- Should inspectors get their own time limited read access, or should evidence always leave as a PDF the school sends? This relates to F-091.
- If we build a source based assistant, what sources does it use and what privacy limits apply? This relates to F-074.
- Phone capture (F-090): is a responsive web page enough, or is offline capture needed on a training ground with poor signal?
