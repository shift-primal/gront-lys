# 0010. Teacher and office accounts: rationale

Back to [the spec](index.md).

## Context

Scope feature #11 lets the faglig leder add, deactivate and reactivate teachers and office staff, resend invitations, and reset a person's password or two factor. Until now only the system admin can bring a person into a school (spec 0008), and only as its first faglig leder. Everyone else the scope promises in the first release (deputy leads, teachers, office) has no way in.

Most of the ground is already decided. Spec 0002 holds the member states (`no_login`, `invited`, `active`, `deactivated`), the roles, `memberTransition`, the school lock and the five year retention. Spec 0004 declares the school actions #11 needs (`member.invite`, `member.resetAccess`, `member.changeRole`, `member.deactivate`, `member.reactivate`, `member.withdrawInvite`, all for the faglig leder only). Spec 0008 built `member_invite`, the hashed one time link, the invite page and its accept paths, and said #11 should reuse them with app role grants. Spec 0009 added email invites (`delivery_id`, the worker making the token, `member_invite_issue_for_email`, the status words) and said #11 should reuse those too. What is left is the people page, the app role grants, and three calls the earlier specs did not make.

The first call is a security one. A login is one account (`user`) across every school it belongs to. A faglig leder of school A who could set a person's password, or receive a reset link to pass on, could sign in as that person and open school B, where that person may be a teacher or even the faglig leder. Two factor (#12) does not exist yet and cannot be the answer. (A copied invite link also lets a leader know the password of an account they created, which the draft of this spec treated as a second path into other schools; the cross check below showed it is not one.)

The second is a gap from the foundation. The app role has UPDATE on every `member` column inside its school (spec 0002), and spec 0002's Follow-up asked #5 to stop an ordinary member from changing their own role or status straight on the row. That item is still open, and #11 is the first feature that writes `member` rows from inside a school. The third is timing: production sends no email until the product domain exists (spec 0009), so whatever #11 does must work on copied links first.

Compliance scope: GDPR. The school is the controller of its people's data and Grønt Lys the processor. Access control changes need an audit trail (art. 5 (2), art. 32), and the people page should show no more than the leader needs (art. 5 (1) c, art. 25 (2)).

## What the law says (from the faglig-leder agent, 2026-10-05)

| Rule | What it says | What it means here |
|---|---|---|
| Trafikkopplæringsforskriften § 5-1 (4) | "Trafikkskolene skal bruke godkjente trafikklærere" | A warning on the invite form; the app does not check approvals (#17 records class authorisations) |
| Trafikkopplæringsforskriften § 5-3 (7) | The school "skal melde fra skriftlig til Statens vegvesen innen to uker når undervisningspersonell begynner eller slutter ved skolen" | A reminder on the invite form; #38 builds the notice from `member_event` |
| Trafikkopplæringsforskriften § 6-6 (5) | The faglig medansvarlig is "en annen trafikklærer ved trafikkskolen" with "minst 3 års undervisningspraksis i vedkommende klasse", and "Faglig leder har likevel hovedansvaret" | A deputy lead is a teacher with extra duty for some classes, so switching between teacher and deputy is a normal role change; the class areas and the three year check belong to #17 |
| Trafikkopplæringsforskriften § 5-5 (4), § 5-6 | The student register and training cards are kept five years | Deactivate, never delete; the teacher's name stays on what they attested (spec 0002's retention) |
| Trafikkopplæringsforskriften § 32-2, § 32-4 | Office staff appear only in Statens vegvesen's own register rules | No legal rule on what office staff may see in the school's tool; spec 0004's matrix stands |
| GDPR art. 5 (1) c, f; art. 25 (2); art. 32 | Data minimisation, security suited to the risk, privacy by default | No emails on the people page, no password ever shown to a leader, an audit row per change |

Nothing in the sector rules speaks to a leader resetting a login. The agent's practice advice, which this spec follows: the leader starts a reset that sends the person a link, never sees or sets the password, and the action is logged. Not confirmed by the agent: whether Statens vegvesen reads § 5-3 (6) as needing notice when a deputy is appointed; that stays with #17 and #38.

## Options considered

### Option 1: a leader only people page on the existing invite machinery, mailbox only resets, a verified mailbox rule, and a database guard (chosen)

`/s/<slug>/personer` for the active faglig leder, the spec 0008 and 0009 invite flow opened to the app role for non leader members, a reset that only queues the normal reset email to the account's own address, a `member_app_guard` trigger with narrower `member_invite` policies, and a `member_event` table.

**Pros**:
- Almost no new machinery: tokens, invite page, email, worker and status words are reused as they are.
- Closes the cross school takeover path without two factor.
- Closes spec 0002's open guard item where member writes start.
- Works on production today with copied links.

**Cons**:
- The reset is useless on production until the email domain is live.
- One more trigger and a set of policies every later member writer must respect.

### Option 2: the leader resets by copied link, like the invite

The reset makes a link the leader copies and hands over, so it works on production today.

**Pros**:
- Works before email; the same gesture as the invite link.

**Cons**:
- The leader holds a working credential for an account that may open other schools: exactly the takeover to avoid. Limiting it to accounts with no other school only moves the risk to the moment the person joins a second one.

### Option 3: no reset at all, people use "Glemt passord"

Drop `member.resetAccess` from #11.

**Pros**:
- Nothing to secure; smallest build.

**Cons**:
- The common phone call ("I can't get in") has no button, and the leader has to explain the forgot password page. Option 1 costs little more because it reuses the same flow.

### Option 4: Better Auth's organization plugin for members and invites

**Pros**:
- Ready made member and invitation endpoints.

**Cons**:
- Spec 0002 declined it; its member model would sit beside ours and fight the leader rules and the RLS policies. Spec 0006 allows only four Better Auth paths.

## Rationale

Option 1 wins because the hard problem in #11 is not the invite (specs 0008 and 0009 solved that) but that one account spans schools. Anything that lets a leader hold a working credential for someone else's account breaks the separation spec 0002 built, so the reset may only ever reach the account's own mailbox. The copied link is the one place a leader holds a credential, and only for an account the link itself creates. That is safe because entering any school takes that school's own invite token: school B's token goes only to the person B invited, who cannot sign in as an account A set up and so reclaims it through "Glemt passord", which ends every session (spec 0006) and leaves A locked out. So holding the password buys A nothing beyond A's own school, where A already sees everything.

The database guard belongs here, not later, because #11 is where member writes from inside a school begin. Spec 0004 keeps actions in core and visibility in SQL, so the guard is deliberately narrow: it only asks "is the actor the active faglig leder, or is this the invitee's own accept", and leaves every finer rule to `memberActions` and `memberTransition`.

A school table for the events, rather than waiting for #13, follows the project rule that access control changes are audited from the start and the pattern `platform_event` set. Ids and roles only keep it free of personal data beyond what the member row already holds.

## Sub decisions

| Decision | Chosen | Why | Runner up |
|---|---|---|---|
| Roles #11 can set | `teacher`, `deputy_lead`, `office`, with role change between them | the law makes a deputy a teacher with extra duty (§ 6-6 (5)), the rules exist, and #17 needs active deputies to assign areas to | teacher and office only, leaving deputies and role change to #17 |
| Two factor reset | moved to #12 | two factor does not exist yet, and its reset needs #12's step up | a disabled placeholder in the menu |
| Reset | queue the spec 0006 reset email to the account's own address | no leader ever holds a credential | a copied reset link (Option 2) |
| Cross school pre registration | no extra rule; a completed reset sets `email_verified` | every accept already needs the joining school's own token, so a known password is not enough (cross check) | refuse a signed in accept of an unverified account active elsewhere (the draft; it only added a dead end on production) |
| Member write guard | a `member_app_guard` trigger plus `app_actor_is_faglig_leder()` | RLS policies cannot compare old and new values; a trigger can, and the helper avoids policy recursion | column grants only (cannot tell the leader from a teacher) |
| Invite table guard | replace spec 0008's permissive `FOR ALL` policy with leader only INSERT and UPDATE, and leader or invitee SELECT and DELETE | a permissive `FOR ALL` policy would OR with any narrower one and let a teacher write invites | restrictive policies layered on the old one |
| Purge of `member_event` | owner only DELETE when `app.purge` is on | the rows must go with the school, yet nobody else may delete them | no foreign keys and never purged, like `platform_event` (would keep member ids of a purged school) |
| Reset throttle | check spec 0006's per email count and one leader reset per member per 15 minutes before calling Better Auth, record only when queued | the server call skips the per IP HTTP rule, and the leader must see the truth | rely on Better Auth (same answer whether sent or not) |
| Audit | a `member_event` school table now | access changes are audited from day one; #13 adds the viewer | wait for #13's `audit_event` |
| Page | `/s/<slug>/personer`, leader only, 50 a page, deactivated hidden by default | the leader is the only one who acts on people; #16 adds the teacher list others see | a section on `/konto` |
| What a row shows | name, role and status words; no email | the scope's "by name, never by email or role code", and data minimisation | email under the name |
| Deactivate and sessions | leave sessions alone; access is checked per request | sessions are global, and ending them would sign the person out of other schools | end every session of the account |
| Reuse of withdrawn rows | reuse the `no_login` row whose last invite was to this email, updating names and role; deactivating a `no_login` row deletes its invite email | the app role may write names, unlike the platform; no invite email kept for a leaver | always a new row |
| Role change on an invited member | not offered; withdraw and invite again | the sent email already names the role | change it and leave the email stale |
| Email limit | 50 email invites and resends per school per 24 hours | keeps one school from using up the shared Mailjet quota | none |
| Email template | a new `member_invite` with `schoolName` and `role` | the leader template says "faglig leder"; no person names keeps the content rule simple | one template with a role field for both |
| Owner of open cases on deactivate | nothing yet; a follow up for #18 or #29 | the leader sees every case already | a non blocking count in the confirm |

## Cross check (2026-10-05)

A different model read the draft and found gaps; each is now settled in the spec:
- Spec 0008's `member_invite_app_all` is a permissive `FOR ALL` policy, so a narrower INSERT policy would have been bypassed. The spec now replaces it (and also stops a teacher reading or deleting other people's invites).
- The draft's verified mailbox rule on the signed in accept did not stop any real attack (every accept needs the joining school's token) and could be bypassed through an email resend under a disabled transport. It is dropped; resets still set `email_verified`.
- The accept clears `invited_by_member_id`, so the guard's accept clause allows exactly that.
- "Disable the trigger for one statement" is not a Postgres thing; the purge now uses an owner only `app.purge` setting the trigger reads.
- The reset through `auth.api` skips the per IP rule and cannot tell a throttled request from a sent one; the spec now checks its own limits first and records only what was queued.
- The invitee's accept now records `invite_accepted` (needed by #38), the AC-16 window and keep alive rule are defined, role change on an invite is dropped, and the missing value sources (delivery id, `queueEmail` arguments, reset target, error words, menu placement) are named.
