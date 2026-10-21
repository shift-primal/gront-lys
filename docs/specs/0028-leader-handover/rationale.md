# 0028. Faglig leder handover and leaving: rationale

The decision record behind [index.md](index.md). `/develop` reads index.md; this file explains why.

## Context

Every school has exactly one faglig leder, and only that person can do most things in Grønt Lys: invite and change people, run the annual plan, read the log, own most cases. Specs 0002, 0010 and 0013 each stopped at the same edge: the leader role is never changed on "Personer", and a leader cannot leave. So today a change of faglig leder, which happens when a leader retires, quits, loses their approval or the school is sold, can only be done by Grønt Lys by hand in the database.

The law makes the change sharp. A school must have an approved faglig leder (tof § 5-3 (1)), SVV can wind up a school without one (§ 5-12 (8)), the change must be notified "straks" (§ 5-3 (6)), and there is no acting leader. The successor must hold a personal approval that Grønt Lys cannot check (tlf § 5). A faglig medansvarlig is "en annen trafikklærer" than the leader (§ 6-6 (5)), so a medansvarlig who takes over loses that role.

The data makes it sharp too. The database refuses member writes from anyone but the active leader (`member_app_guard`), and the moment the outgoing leader steps down, they stop being that person, inside the same transaction. A partial unique index allows only one active leader, so the outgoing row must change first. Cases default to the leader as owner and an owner always sees their case, so a leader who becomes a teacher would keep reading colleagues' deviations. The annual plan is written only by "the active leader", which is a role check, so it follows the role on its own, but lines exist for the successor (as a teacher) and not for the old leader.

Spec 0002 planned for a successor invite: a second, waiting `faglig_leder` member beside the active one, accepted as part of the handover. Core already has `handover` with an invited branch and an accept error `handover_required`, but nothing at the edge uses them.

## Options considered

### Option 1: A successor invite, as spec 0002 planned

The active leader invites a successor as faglig leder. The accept either completes the handover at once, or leaves the successor waiting until the leader confirms.

**Pros**:
- Matches the plan in spec 0002 and the issue; core's `handover` invited branch gets used.
- An outside successor never shows as a teacher.

**Cons**:
- Extends `member_app_guard` (the invitee's accept would have to demote the leader who invited them) and all four `member_invite` policies, the riskiest part of the people model.
- If the accept completes it, the leader loses control of the moment the role moves (any time within 7 days). If the leader confirms after, a new waiting state is needed between accept and handover, with its own landing page for a person who has an account but no school.
- The successor has no access before they become leader, so no time to learn the school.

### Option 2: Hand over only to an active member; an outside successor joins as a teacher first (chosen)

The handover lists only active teachers and medansvarlige. An outside successor is invited on today's teacher invite (every faglig leder is an approved trafikklærer by tlf § 5 (1)), and the leader hands over when they choose. One transaction ends the successor's areas, moves the old leader's cases, records the event, and swaps the two rows through one definer function.

**Pros**:
- No change to the invite, the accept, `member_app_guard` or the `member_invite` policies.
- The leader picks the moment, and the successor can learn the school first.
- Joining as a teacher starts the § 5-3 (7) staff notice (#148), which the law likely wants anyway.

**Cons**:
- An outside successor shows as "Lærer" for a while, with the teacher card and readiness gaps that come with it.
- A new definer function that writes on the app role's behalf.

### Option 3: Deferrable leader constraint instead of a definer function

Same flow as Option 2, but the `member_one_faglig_leder` index becomes a deferrable exclusion constraint, so the app writes the successor first (while the actor is still leader) and the outgoing row second.

**Pros**:
- No definer function; the guard needs no exception.

**Cons**:
- The one leader rule is then checked only at commit, as a different error (`23P01`), which every other leader write (platform invite, reactivate, accept) and `mapConstraintError` would have to learn.
- Changes a constraint four specs rely on to save one function.

### Option 4: Leave it to Grønt Lys by hand

Keep the role change as SQL on the owner connection, with a runbook.

**Pros**:
- No code.

**Cons**:
- Every leader change waits for us, at the moment the law says "straks", and the old leader keeps their access until we act.

## Rationale

Option 2 gets the whole job done with the smallest change to the part of the system that keeps schools apart. The successor invite in Option 1 sounded natural when spec 0002 was written, but it only pays off for an outside successor, and the law already makes every successor a trafikklærer who can join as one. Taking that path keeps the invite and accept code, which every school relies on daily, exactly as it is, and gives the leader control of the date, which matters because the successor must be approved by SVV and the change notified at once.

The definer function beats the deferrable constraint (Option 3) because it is narrow: one entry point that checks the caller is the active leader and the successor is an eligible active member, and then writes two rows. It follows two functions the project already trusts (`app_actor_is_faglig_leder`, `app_redact_plan_event`), and nothing else about the leader rules changes. Core still decides; the function is the backstop.

Moving the old leader's cases, closed ones included, follows data minimisation (GDPR art. 5 (1) c): the old leader owned them as faglig leder, not as a teacher, and the case history keeps who owned them. Ending the successor's areas in the same write follows § 6-6 (5) directly. No successor is allowed, because it happens and because Grønt Lys should show the school's real state, but with the risk spelled out in the law's words, and with Grønt Lys inviting the next leader as it does for a new school.

Not in this spec: sending the notice itself (#148 reads the events), an email to the new leader (they learn at their next sign in, and a template for a once in years event costs more than it gives), and a way for the platform to make a current member leader again (rare, SQL by hand).
