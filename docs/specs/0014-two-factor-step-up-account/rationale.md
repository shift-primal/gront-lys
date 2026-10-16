# 0014. Rationale: two factor, step up, and account settings

Back to [the spec](index.md).

## Context

Scope feature #12 (`docs/scope/access.md`) asks for two factor with an authenticator app and recovery codes (F-077), a fresh confirmation before sensitive actions (F-079), and changing your own password and email (F-076). Three earlier specs left work here: spec 0006 promised two factor for the system admin, password and email changes through new allowed endpoints with their own event kinds, and trusted devices that skip the email throttle, which closes the last lockout path of the sign in throttle; spec 0008 made #12 a condition before the first real school is invited, because the admin area is behind a password only; spec 0010 moved "reset a person's two factor" here, behind step up, and asked to consider step up for deactivate and role change.

The app holds data that raises the stakes of a stolen login: teacher health certificate dates and employment (art. 9 data in places), pupil deviation cases, and the controls that decide who sees them. One login is one account across every school it belongs to (spec 0002), so a weakness in one school's handling of an account reaches the others. The faglig leder is a single person per school with every right in it, and the system admin can create schools and invite leaders.

The forces pulling the other way are practical. Small schools have teachers without a work phone, and some share one office PC. Production cannot send email until the product domain exists (spec 0009). The stack runs Better Auth 1.7.7, pinned, with our own throttle, hooks and a short list of exposed endpoints (spec 0006, AC-17). Better Auth keeps `freshAge`, a session age check, but a session can be days old and still in active use, so session age cannot stand for "the person is here now".

Not deciding keeps the admin area on a password only and blocks the first real school (spec 0008), and leaves every sensitive action one click away from anyone at an unlocked PC.

### What the law says (faglig-leder agent, 2026-10-15)

- No rule requires two factor for any school role. GDPR art. 5 (1) f and art. 32 (1) require security "egnet med hensyn til risikoen", for the school (controller) and Grønt Lys (processor) alike; art. 24 (1) wants the measures reviewed; art. 25 wants default access limited to what is needed. None names a method. Health certificates (art. 9) and police certificates (art. 10) raise the risk.
- Trafikkopplæringsforskriften § 32-4 (role based access, training before access) governs Statens vegvesen's own registers (§ 32-3), not a school's system; at most an analogy.
- Nothing regulates who may change a login email, confirming a new address, logging security events, how long such logs live, or which actions need a fresh confirmation. These are security practice under art. 32, and the retention needs a stated purpose and period (art. 5 (1) e), which spec 0006 already gives `account_event`.
- Art. 32 (1) b and c point to a recovery path; art. 32 (4) makes the leader's reset an instruction from the school.
- The agent's practice advice: required for the faglig leder and any role that can change roles or reset accounts, offered to the rest; if optional for some, record why, so the school can show its choice was reasoned. Datatilsynet's guidance pages could not be fetched, so this spec does not cite them.

## Options considered

### Option 1: Better Auth's two factor plugin, our own step up on the session row, Better Auth's change flows

Turn on the `twoFactor` plugin in the existing Better Auth setup: TOTP (time based one time codes from an authenticator app), encrypted recovery codes, its lockout after ten wrong codes, its trusted device cookie, and its two step sign in. Step up is a `confirmed_at` timestamp on our `session` row, checked by our server function wrappers, set by a `confirmStepUp` function or at sign in. Password change uses Better Auth's `/change-password`; email change uses its change email flow, called from our server functions.

**Pros**:
- No new service or dependency beyond a tiny QR encoder; the crypto, encryption at rest and lockout are maintained upstream and already in the pinned version.
- Step up lives where permissions are already checked, one flag per function, and the guard test can enforce the list.
- Fits the existing hooks, events and allowed path pattern of spec 0006.

**Cons**:
- Six more Better Auth paths reach the world, and our hooks depend on the plugin's paths and identifiers, so upgrades need care.
- The secrets are encrypted with `BETTER_AUTH_SECRET`, which ties that secret's rotation to every enrolled account.

### Option 2: Passkeys (WebAuthn) as the second factor

Use Better Auth's passkey plugin instead of TOTP: the phone or laptop's own biometric or PIN signs a challenge.

**Pros**:
- Phishing resistant, nothing to type, and most phones and laptops support it.

**Cons**:
- Recovery and shared PCs are harder: a passkey lives on a device or a platform account, and staff on a shared office PC or an older Windows machine fall back to something else anyway.
- The scope names an authenticator app and recovery codes; passkeys would be a second build on top, not instead.
- The passkey plugin is a separate package with its own version line next to our pinned core.

### Option 3: Email codes as the second factor

Send a six digit code by email at each sign in (the plugin's OTP method).

**Pros**:
- No app to install; works for everyone with an inbox.

**Cons**:
- Production sends no email until the product domain exists, so it cannot work for the system admin now, which is the one account spec 0008 needs it for.
- A stolen email password opens both factors, and the reset email already goes to the same inbox, so it adds little.
- Every sign in costs a delivery and depends on Mailjet being up.

### Option 4: A hosted identity provider for MFA

Move sign in to a hosted provider that offers MFA, step up and account settings.

**Pros**:
- Feature complete, with passkeys and risk scoring on top.

**Cons**:
- Undoes spec 0001 and spec 0006 (self hosted Better Auth, our session table, our events), and moves personal data to a new processor that needs its own agreement and EU hosting checks.
- Cost per active user, and a hard dependency for every sign in.

## Rationale

Option 1 meets every force in Context with what is already deployed. The system admin needs two factor before the first school, and email cannot carry it in production yet, which rules out Option 3 as the base. Option 4 throws away the session model, events and throttle that specs 0006 to 0010 built on, for features a single person team does not need yet. Option 2 is the better factor in the long run, but it does not cover the shared office PC or the recovery story the scope asks for, and adding it later on top of TOTP costs nothing that Option 1 makes harder; it is on the backlog.

Step up as our own timestamp, rather than Better Auth's `freshAge`, is the call that makes the "unlocked PC" story work: a seven day session is normal here (spec 0006), so session age says nothing about who is at the keyboard, while a ten minute confirmation does. Putting the check in the wrappers, beside `can`, means a function cannot forget it once the guard test lists it.

### Sub decisions

| Decision | Pick | Why | Runner up |
|---|---|---|---|
| Who must use two factor | System admin and any account that is an active faglig leder anywhere; offered to everyone else (Kasper chose this, 2026-10-15) | These accounts can change roles, reset access and see everything; teachers without a phone are a real case | Required for everyone |
| What a step up asks | The password, or the authenticator code when two factor is on | The code proves the phone is here; the password alone is weaker when it is the factor an attacker likely has | Always the password |
| Step up window | 10 minutes per session | Long enough for a batch of people changes, short enough for an unlocked PC | 5 minutes |
| Which actions step up | People: role change, deactivate, reactivate, reset email, two factor reset; own email change; admin: pause, resume, close, leader two factor reset (Kasper chose this, 2026-10-15) | Every action that can hand over or lock someone out of access; daily case work stays smooth | Only account changes and resets |
| Remembered browsers | 30 days, skipping the code and the per email throttle (Kasper chose this, 2026-10-15) | Better Auth's default; closes spec 0006's last lockout path; unticked by default for shared PCs | 7 days |
| Leader's lost phone | Recovery codes first, then the system admin in `/admin` after a phone check (Kasper chose this, 2026-10-15) | A school has one leader; support with a log line and an email is the honest path | Recovery codes only, else a container command |
| Leader reset scope | Only for accounts that are not a system admin or an active faglig leder anywhere | A leader of school A must not weaken the login of school B's leader; the reset alone hands over nothing (no password), but it removes a factor | No limit |
| Session on reset | End all the person's sessions | A lost phone may mean a lost device with a live session | Keep sessions |
| Email change flow | Approve from the old address when verified, then confirm the new one, in our own `email_change` table | Nobody with only a stolen session can move the login; Better Auth's own flow signs in whoever opens the last link and its tokens cannot be revoked (cross check) | Better Auth's flow with the minted session deleted afterwards |
| Email taken | Answer the same as free, refuse only when the last link is used | The form must not reveal who has an account | Refuse at once |
| QR encoder | `uqr` (one small dependency free package, returns a grid we draw as SVG rects) | Fits the design lint (no raw colours) and both themes; nothing renders HTML strings | `qrcode` (larger, renders its own SVG or canvas) |
| Where enable and disable run | Better Auth's own endpoints, exposed | They already check the password and return the setup data; wrapping them adds a hop and no rule | Server functions calling `auth.api` |
| Where email change runs | Our server functions and table | It needs step up, the disabled email check, single use links and no session on the link | Expose `/change-email` and `/verify-email` |
| Recording `sign_in` | In a small plugin after `twoFactor()` (Better Auth runs `hooks.after` before plugin hooks) | The `session.create` database hook also fires for the session the plugin deletes before the code step | Keep the database hook and delete the extra row |
| Lockout | Better Auth's: 10 wrong codes, 15 minutes, per account | Guessing a six digit code needs the password first; per account stops a botnet | Our own throttle keys |

## Cross check (2026-10-15)

A different model read the draft against Better Auth 1.7.7's source and found 20 items; the full list with fixes is in the project's `specs/0014-cross-check.md`. The ones that changed the design:
- A password alone could turn off the second factor or swap in a new app; those actions now also need a code step up, and minted sessions keep the old `confirmed_at`.
- `verify-totp` with a session skips the plugin's lockout; it is now refused once two factor is on.
- Better Auth's email change signs in whoever opens the last link and its JWT links cannot be revoked; email change is now our own single use flow.
- A support reset left the password standing; it now also forces a password reset to the leader's own mailbox.
- Our `hooks.after` runs before the plugin's, so the sign in logic moved into a small plugin placed after it.
- Step up failures no longer count toward the sign in lockout (a stolen session could lock the owner out); recovery codes work in step up.

## Review follow ups (2026-10-16)

The fresh model review found that anyone with the password could keep the owner's code step locked: the plugin's lockout counted per account, from any IP. Kasper chose to fix it. The counts now follow spec 0006's sign in throttle: one per account and IP (10 in 15 minutes) and a looser one per account (20 an hour) that ignores codes the IP count already refused. A wrong code from an attacker's IP then no longer locks the owner's own IP, and the account wide count still caps guessing at about 480 codes a day across many IPs. Runner up: scoping the lock to one code step only, which lets a guesser restart a code step with the password as often as they like. The `code_step_locked` email turns a lock into a warning that the password is known.

The password check count moved from per account to per session for the same reason: a stolen session could use up the owner's tries. A session cannot be made without the password (and the code), so a per session count still stops guessing through one stolen session.

Turning two factor on now ends the other sessions, since that is the moment a leader's account is meant to become safe, and a session made before it had only the password behind it.

## References

**Project sources**:
- Specs 0001, 0002, 0004, 0006, 0008, 0009, 0010; `docs/scope/access.md` #7, #11, #12.
- `apps/web/src/features/auth/auth.ts`, `apps/web/src/features/access/*-fn.ts`, Better Auth 1.7.7's `two-factor` plugin source in `node_modules`.
- `docs/legal/gdpr.md` (art. 5, 24, 25, 32, 33), `docs/legal/trafikkopplaeringsforskriften.md` (§ 32-3 to § 32-7).

**Practices & standards**:
- TOTP (RFC 6238) with recovery codes; re-authentication before sensitive actions; confirming an email change from the old address; no account enumeration in forms.
