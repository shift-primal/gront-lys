# Features: Quality

Deviations, student feedback, and the leader's own missed deadlines.

## TEA deviations

Errors in how training was registered in TSK-registeret (TEA). The faglig leder must make sure mandatory training is reported (tof § 6-6 (1) k), within four days of it being done (§ 7-6 (1)). The law says "dager" and does not say calendar or working days.

### F-047 TEA deviation list · first release
**Job:** work through registration errors.
**What Grønt Lys does:** one name everywhere ("TEA deviation"). Columns: reference, student reference, teacher, class, date found, error type, status, and a "days left" chip for the four day rule. Filters for status, teacher, error type and date range. The deadline is also a reason an item sits in the inbox.
**Rules:** a date found in the future is rejected.

### F-048 Report a TEA deviation · first release
**Job:** log a registration error quickly and safely.
**What Grønt Lys does:** a short form, also from a teacher card and a phone page (F-090): student reference, teacher, class, training detail, registration type (ordinary or historical backfill), date the training was done, date found, date reported to TSK (optional), where it was found (reporting or a TEA check), error type, main cause (human error, missing routine, misread rules, internal system error, transfer from another school, notice from Statens vegvesen, unknown) and a description.
**Rules:**
- The student reference is a number, never a name.
- The report goes straight to the faglig leder. The reporter gets a receipt but no access to the handling.
- Grønt Lys computes and stores whether the report was late. If the report date is unknown, it is marked neither late nor on time, rather than guessing.
- A double submit creates one case, not two (F-084).

### F-049 Handle a TEA deviation · first release
**Job:** investigate, correct, tell the authority if needed, verify, close.
**What Grønt Lys does:** a step view: triage, investigate, correct, notify, verify, close. Each step shows only its own fields, and earlier steps are read only. Fields: next status and a reason, cause, corrective action, authority notified or judged not reportable, the authority's feedback, verification date and result, final report, and whether it is shared with the reporter. From the case the leader can create a follow up or a meeting, and generate the archived report (F-064).
**Rules:** only the allowed next steps are offered.

## General deviations

Deviations as cases are the school's own quality routine, not a duty in the regulation ([Not in the law](../../legal/index.md#not-in-the-law)).

### F-050 General deviation list · first release
**Job:** track incidents and broken routines.
**What Grønt Lys does:** part of the one case model. Columns: reference, date, type, class, short description, severity, status, owner, age, reported by. Filters for status, type (vehicle incident, broken equipment, incident with a student in the car, broken routine, near miss, other) and severity. Critical cases always go to the top of the inbox.

### F-051 Report a general deviation · first release
**Job:** register something that went wrong.
**What Grønt Lys does:** from the inbox, a hospitering case or a phone page (F-090): type, vehicle (for a vehicle incident), class, how it was found (own observation, teacher report, student feedback, during hospitering, office report, routine control, other), severity, affected teacher, date, short description and text.
**Rules:** the reporter may suggest a severity; the leader sets or adjusts it.

### F-052 General deviation case file · first release
**Job:** build a fair, traceable record of what happened and what was decided.
**What Grønt Lys does:** a summary (status, severity, date, type, class, vehicle, reporter, source), the description, and actions to change status, escalate to a meeting, create a follow up or create a hospitering. Append only sections:
- **Facts:** timestamped entries. Each can be shared on its own with the affected teacher, who then sees exactly that entry.
- **Assessment:** text, category (deviation, guidance need, complaint, misunderstanding, other), risk (not assessed, low, medium, high), and whether it needs immediate action.
- **Statements.**
- **Parties:** role (affected teacher, other teacher, student, office, other), a registered person or a free text label such as a student reference.
- **Conclusion:** text, outcome (confirmed, partly confirmed, not confirmed, reclassified), owner and reason, then close.
- **Timeline.**
**Rules:** every text section reminds the writer to leave out health data, sick leave and criminal matters, and to refer to students by number. This structure is the model for the shared case timeline (F-087).

## Student feedback

Evaluating the teaching is one of the faglig leder's duties (tof § 6-6 (1) e). How feedback is gathered is up to the school.

### F-053 Request anonymous student feedback · next
**Job:** hear from students about a named teacher without knowing who said what.
**What Grønt Lys does:** the leader picks a teacher, enters the student's reference number and email, and picks a message template (free text, after completed training, general). Grønt Lys shows a preview of the email and of the student's form, then sends a one time link. The student answers anonymously.
**Rules:** the email address is used once to send and is never stored. The message may not contain the student reference. The link is added automatically.

### F-054 Student feedback cases · next
**Job:** read and act on feedback.
**What Grønt Lys does:** a list filtered by teacher and date, with a response rate per teacher.
**Rules:** only the faglig leder has access; the teacher never sees the content. Unanswered or unhandled feedback can create a leader deviation (F-055).

## Leader deviations

### F-055 Leader deviation log · next
**Job:** keep an honest record of the leader's own missed deadlines.
**What Grønt Lys does:** entries are created on their own when a deadline for a leader action passes (a routine, student feedback, and other sources). Each rule is shown ("an entry is created N days after …"), with the time the check last ran. New entries show in the inbox. Filters for role (faglig leder, deputy lead), source and date. The log exports to PDF through reports.
**Rules:** entries can't be edited or deleted, only commented on. The log is a record the school keeps, not a judgement of the person.
