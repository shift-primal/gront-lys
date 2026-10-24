# 0037. New case email: rationale

Back to [the spec](index.md).

## Context

Every role can create an avvik or a TEA avvik (`creators` in `packages/core/src/cases/types/`). Before Grønt Lys, a teacher told the faglig leder in person; in the app the report lands in Saker and I dag, which the leader may not open for days. For a TEA error the correction must be registered within four days of the training (tof § 7-6 (1), spec 0021 sets it as the case's due date), so a silent report is a new risk the app itself adds. Kasper moved this slice of #142 into launch on 2026-10-24 as #223.

Email already works end to end (spec 0009, Mailjet live since #191). Every email is one `email_delivery` row plus a `send_email` job queued together by `queueEmail`, with typed fields per template and no free text.

## Options considered

### Option 1: Queue from the two report actions, through a shared helper and a core rule (chosen)

The report actions already hold the transaction, the actor and the created case. A small web helper asks core whether to notify and calls `queueEmail` on the same transaction.

**Pros**: atomic with the create, no new job, no polling; the core rule is easy to extend in #142.
**Cons**: each new report path must call the helper (two today).

### Option 2: Inside `createCaseRecord` for every type

**Pros**: no caller can forget it.
**Cons**: `createCaseRecord` also runs in seeds and worker jobs, has no school name, slug or email switch, and would need email deps threaded into the db layer.

### Option 3: A scheduled job that scans for new cases

**Pros**: no change to the write path.
**Cons**: delay, a cursor to keep, and the "sent once" bookkeeping that the atomic queue gives for free. It belongs to #142's digests.

### Option 4: A second `withSchool` transaction as the leader to check visibility

**Pros**: literally reads the case as the recipient.
**Cons**: a second transaction cannot share the create's commit, so a rollback could still send. The faglig leder sees every case by `app_case_visible` (`m.role = 'faglig_leder'`), so the check is proven once by an integration test instead.

## Rationale

The email must never go out for a case that did not commit, and must go out the moment it did; only a queue in the same transaction gives both. Keeping the decision in core (`newCaseNotice`) and the type list in the registry (`notifiesLeader`) keeps the rule testable and lets #142 widen it without touching the write path again.

Typed fields instead of a ready link follow the two factor notice: the worker builds the link from its own `APP_URL`, so the payload never carries a URL and the `link_refused` guard stays a safety net. Spec 0009 said a template takes nothing from a case; this template takes the case's type, reference and due date, which #223 asks for and which name no one. Title, text, class, severity, student numbers and people stay out, so a forwarded or leaked email tells nothing about who or what.

Only avvik and TEA avvik notify (recommended to Kasper on 2026-10-24): they are reports someone else makes and the leader must act on. Follow ups are made by leaders; meetings and hospitering are planned work with a date and an owner, and an email for each would be noise until #142 brings preferences. The reporter's role stays out of the email too: in a small school the role often names the person.

Recommended without asking: the subject and body words (a draft in the spec, easy to change), skipping the queue when email is disabled (as the people and two factor emails do, so no row ends `transport_disabled` for nothing), and sending nothing on a replayed create (the form's id already made the first one send).
