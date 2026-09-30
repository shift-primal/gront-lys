# Features: People

Teachers, their authorisations and competences, onboarding, and hospitering.

## Teachers

### F-030 Teacher list · first release
**Job:** find a teacher and see their status at a glance.
**What Grønt Lys does:** a searchable list with name, email, classes, phone, status and access level, and one readiness dot per teacher from the readiness board (F-088): expiring health certificate, unconfirmed class, overdue hospitering. Filters for status and class; sort by name or recertification date. "Add teacher" lives here (F-073).
**Rules:** the access level is enforced when the card opens.

### F-031 Teacher card · first release
**Job:** keep one teacher's professional record correct.
**What Grønt Lys does:** a small header with name, role, email, mobile, health certificate valid until, status, employment period and readiness. Below it, sections with one save each: overview, authorisations (F-032), teaching toggles (F-034), competence (F-035), and history. Links to the teacher's year wheel, "report a TEA error" and their student feedback.
**Rules:**
- Status is active, substitute, sick leave or left. The leader decides whether the teacher may edit their own contact details.
- A card can be deleted only if it has no history. Otherwise the status is set to left, which keeps the history.
- The health certificate (class D level) must be renewed every 5 years (tlf § 18 (5)).

### F-032 Class authorisations with confirmed control · first release
**Job:** record which classes a teacher may teach, confirmed against Statens vegvesen.
**What Grønt Lys does:** a small step per class: what was shown (not checked, shown on Statens vegvesen's pages, looked up in Norsk Førstehjelpsråd's register, other documentation), the date checked, and the valid until date. The leader then confirms that they checked the approval period, and the confirmation is signed with the date and their name. A recertification item arrives in the inbox 90 days before expiry.
**Rules:**
- A class is not active until the control is confirmed. Until then it waits for confirmation and shows as needing action.
- An existing authorisation can be confirmed again without changing its date.
- When valid until passes, the authorisation becomes historical. It is never deleted, and its history is permanent.
- Backfilled authorisations are labelled as reference only, not official documentation (F-081).
- Only qualified staff may teach (tof § 6-6 (1) f); approval rules per class are in trafikklærerforskriften ([docs/legal/index.md](../../legal/index.md)).

### F-033 Assign deputy lead areas · first release
**Job:** make someone the faglig medansvarlig for MC, AM146 or Traktor.
**What Grønt Lys does:** on the teacher card, the leader sets the role and ticks areas, each showing who holds it today. Eligibility is checked before a box can be ticked, with one line saying why someone isn't eligible.
**Rules:**
- The law allows a faglig medansvarlig for AM146, A1, A2, A and T, when the faglig leder lacks teaching competence in that class. They need teaching rights and at least 3 years of teaching practice in each class of the area (tof § 6-6 (5)).
- One holder per area; one person may hold several areas; a deputy lead must hold at least one area (product rules).
- Taking an area from someone else needs an explicit takeover confirmation.
- Changes are reportable to Statens vegvesen (F-072), and the role change asks for your identity again (F-079).

### F-034 Teaching toggles for TGK, TIM and first aid · first release
**Job:** decide who teaches the basic traffic course (TGK), the traffic in the dark course (TIM) and first aid.
**What Grønt Lys does:** three toggles in a compact row on the teacher card.
**Rules:** TGK and TIM follow the ordinary teacher approval, with no extra check. First aid needs an instructor approval from Norsk Førstehjelpsråd (tof § 6-1 (5)), so it turns green only when a valid first aid competence is recorded (F-035). A teacher can't turn these off alone; the leader sets them after a conversation.

### F-035 Competence records · first release
**Job:** keep structured, time limited qualifications.
**What Grønt Lys does:** rows of type (basic teacher training, class extension, faglig leder training, safety course instructor, first aid, continuing education, BE and B96 approval, load securing course, and more), description, issuer, valid from, valid to (empty means ongoing) and a note. Expiry reminders go to the inbox.
**Rules:** record only what the faglig leder needs; it is not a staff archive. Continuing education requirements per approval period are in tlf § 23 to § 25.

### F-036 Sick leave periods · later
**Job:** document absence that explains moved deadlines, without storing health data.
**What Grønt Lys does:** from date (required) and to date (optional). When a follow up deadline falls inside a sick leave period, it suggests moving it.
**Rules:** only the fact and the dates are stored, never the cause, diagnosis or grade. Used only to explain moved activities and to show the inspector the school ran lawfully. Not shown on the card, and never used for absence statistics.

### F-037 Teacher history timeline · later
**Job:** see everything that has happened with one teacher.
**What Grønt Lys does:** one timeline across hospitering, meetings, follow ups, plan executions, deviations and onboarding, filtered by type. With the one case model (F-087) it is a query over the cases the teacher is part of.
**Rules:** student feedback about the teacher is linked for the leader only; the teacher never sees it.

### F-038 Approvals matrix · next
**Job:** mirror what Statens vegvesen has approved each teacher for.
**What Grønt Lys does:** a read only matrix of teachers against approval areas (B, TGK, BE96, load securing, MC, AM146, T, S, heavy, faglig leder, first aid), plus each teacher's continuing education period, above a strip of the school's offered classes. It reads the same data as the teacher card; edits happen in one place.
**Rules:** Grønt Lys judges nothing here; it mirrors what the authority has approved. First aid comes from Norsk Førstehjelpsråd.

## Onboarding

### F-039 Onboarding templates · later
**Job:** define a standard introduction for new staff.
**What Grønt Lys does:** a template has a name, a target role (all, teacher, office), a class (or none), an experience level (any, new to the job, experienced), and activities, each due a number of days after the start. Two or three starter templates ship with the product (new teacher, experienced teacher, office).
**Rules:** editing a template creates a new version, and running flows keep the version they started with. Meeting and hospitering activities are created as real cases when the flow starts.

### F-040 Start and run onboarding · later
**Job:** give a new person a tracked introduction.
**What Grønt Lys does:** adding a teacher (F-073) offers to start onboarding with a suggested template. The activities show up in the inbox. Empty states always link to the next step.

## Hospitering

Observing a teacher's lesson supports the faglig leder's duty to guide and check every teacher (tof § 6-6 (1) c). The word itself is not in the law ([Not in the law](../../legal/index.md#not-in-the-law)).

### F-041 Hospitering frequency monitor · next
**Job:** keep observation of teachers on schedule.
**What Grønt Lys does:** each teacher who is due for observation under the frequency rules (F-042) becomes an inbox item, with the next due date shown per teacher. The case list has filters for status, variant (collegial or leader spot check), purpose, arena (driving lesson, theory, course, other), sub arena and date range. The rules and categories live on a settings page.

### F-042 Minimum frequency rules · next
**Job:** set how often teachers must be observed.
**What Grønt Lys does:** a rule applies to a purpose category (all teachers) or to one teacher, with a minimum interval in days (default 180).
**Rules:** a rule for one teacher replaces the category rules for that teacher. The routine category covers every teacher, even those never observed. Other categories only warn for teachers who already have a case in that category.

### F-043 Hospitering purpose categories · next
**Job:** name why an observation happens.
**What Grønt Lys does:** four standard categories (routine, onboarding of a new teacher, follow up after a deviation, quality assurance) that can be renamed or hidden, plus the school's own. Internal codes never show.

### F-044 Plan a hospitering · first release
**Job:** plan an observation.
**What Grønt Lys does:** one short form: variant (collegial or leader spot check), purpose category, origin (planned, spontaneous spot check, teacher asked for it), person observed, class (limited to that person's classes), arena and sub arena, title, date, optional times, place, observer, purpose and expectations. The initiator defaults to me. People are shown by name. The historical block shows only when "this happened in the past" is chosen (F-081).
**Rules:** a spontaneous spot check needs a reason, logged as its own event.

### F-045 Hospitering case file · first release
**Job:** document the observation fairly, with each voice kept apart.
**What Grønt Lys does:** the details, then separate sections, each with its own writer:
- **Observation:** written by the observer.
- **Reflection:** the observed teacher's own view.
- **Fact corrections:** by the observed teacher. They never overwrite the observation.
- **Joint closing:** written by both.
- **Leader comment:** kept apart from the others.
- **Visibility:** standard (leader and those involved) or extended team (all teachers at the school).
- **Timeline:** read events are logged, and the leader can see who opened the case.
The observer and the teacher can write their sections from a phone (F-090).
**Rules:** edit rights are per section and per role; see [roles and data](../roles-and-data.md#roles-and-permissions).

### F-046 Hospitering status flow and spin off cases · first release
**Job:** move a case to closed and act on findings.
**What Grønt Lys does:** planned → done → follow up → closed, or done → closed. From the case, the leader can create a follow up or a deviation that links back. Closing offers to tick the matching plan line (F-021).
**Rules:** the initiator, the faglig leder, or a deputy lead in their area can change the status. Closing needs the joint closing, or a written reason for the exception.
