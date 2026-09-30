# Features: Cross cutting

Rules that hold for every kind of record.

### F-081 Historical backfill · first release
**Job:** bring in records from before the school started using Grønt Lys, without faking official evidence.
**What Grønt Lys does:** a "this happened in the past" option on create forms (meetings, follow ups, hospitering, deviations, vehicle events, class authorisations), and a bulk import for many records at once.
**Rules:**
- A backfilled record is saved as closed, unless it is marked as still needing follow up.
- It sends no notices.
- Wherever it shows, it is labelled as backfilled history: a reference, not official documentation.

### F-082 Link related cases · first release
**Job:** connect a follow up to the meeting, deviation or observation it came from.
**What Grønt Lys does:** a search picker: type a name, title or reference and pick from the results. Links show on both cases, and every case has a small "related" panel. Creating a case from another case links them on its own.

### F-083 Append only history on every case · first release
**Job:** make the record trustworthy for an inspector.
**What Grønt Lys does:** one timeline per case in the one case model (F-087): notes, facts, statements, agenda points, addenda, deadline changes, status changes, and plan line changes after the lock.
**Rules:** entries are added, never overwritten. Moving a deadline, changing a locked plan, and reopening a case each need a reason. Reads of sensitive cases are logged.

### F-084 Safe concurrent editing · first release
**Job:** stop two people from silently overwriting each other, and stop double submits.
**What Grønt Lys does:** every save checks that the record hasn't changed since it was opened. If it has, a friendly message shows what changed. A form submitted twice creates one record.

## Patterns across the product

- Creating a record notifies the people it concerns (the owner of a follow up, the participant of a meeting).
- Students are only ever referred to by a number.
- Every free text field about people reminds the writer to leave out health data, sick leave details and criminal matters.
- People are shown by name everywhere, never by email or an internal code.
- Every case type uses the one set of stages and the one severity scale (F-087).
- A record can't be marked done with a date in the future.
