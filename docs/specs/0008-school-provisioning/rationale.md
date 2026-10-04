# 0008. School provisioning: rationale

Back to [the spec](index.md).

## Context

Production holds no accounts and no schools. `pnpm db:seed` refuses production, and `pnpm auth:set-password` only sets a password on an account that already exists (spec 0006). So nobody, not even you, can sign in to production today, and the next step for a real school is getting both the operator and the school's first faglig leder in.

Spec 0002 already decided most of the ground: a separate platform database role (`gront_lys_platform`) that can create schools and first leader invites but never read names or school data; a `system_admin` table written only by the owner; and the member states `no_login`, `invited`, `active`, `deactivated` with all the leader rules (one active leader, one waiting invite, the platform may only touch a first leader invite while no leader is active). What it left to this feature is the admin area itself, how an invite reaches a person and how they accept it, how the first admin account gets into production, and how operator actions are recorded.

Two constraints shape the timing. Email does not work in production yet (`EMAIL_TRANSPORT` is `outbox` or `disabled`, and `outbox` is refused in production); #9 adds it later, and you chose to build #10 first. Two factor (#12) also comes later, though spec 0006 already said the system admin must have it.

Compliance scope: GDPR. Each school is a controller and Grønt Lys its processor. GDPR art. 28 (3) says processing by a processor "skal være underlagt en avtale". Storing the first leader's name and email is already processing on the school's behalf (art. 4 nr. 2), so the agreement must govern it from the start. The law also ties a school's approval to its trade name, organisation number and business address (trafikkopplæringsforskriften § 5-2 (2)), and requires the faglig leder to be approved by Statens vegvesen (trafikklærerforskriften § 5), but it places no duty on the system operator to check that approval. (From the faglig-leder agent, 2026-10-04.)

## Options considered

### Option 1: admin area in the web app on the platform role, own invite table, copy link until #9 (chosen)

`/admin` routes in the existing TanStack Start app, a `platformHandler` wrapper on the platform connection, a `member_invite` table with hashed one time tokens, the link shown once to the admin (no email until #9), and `pnpm admin:create` on the owner connection for the first admin.

**Pros**:
- Reuses the sign in, the platform role and its policies, the job queue and the page shell; no new service.
- Works before #9; #9 only adds sending.
- The invite table and page carry straight over to #11.

**Cons**:
- A fourth handler pair for the guard to know about.
- The admin area shares a deploy with the school app, so an admin bug ships with everything else.

### Option 2: Better Auth's invitation and admin plugins

Use the organization plugin's invitations and the admin plugin's roles.

**Pros**:
- Ready made invite endpoints and token handling.

**Cons**:
- Spec 0002 declined the organization plugin and chose the `system_admin` table over the admin plugin role; the plugin's member model would sit beside ours and its rules would fight the leader rules.
- Opens more Better Auth endpoints, against spec 0006's four allowed paths.

### Option 3: terminal only provisioning

`pnpm school:create` and `pnpm school:invite` print the link; no admin pages.

**Pros**:
- Smallest build; no admin UI to secure.

**Cons**:
- Every pause, resend or close needs the terminal and production secrets on your machine.
- Nothing for #13 to show beyond log lines, and no path to letting anyone else operate.

### Option 4: a separate admin app

A second small web app for the operator.

**Pros**:
- The admin surface can be firewalled apart.

**Cons**:
- A third Docker image, deploy and sign in for one person's use; too much to operate for a solo builder.

## Rationale

Option 1 wins because the hard parts already exist. The platform role's grants and policies were designed precisely so an admin area could create schools and leader invites without ever reading school data; putting the area in the same app means the sign in, session list, throttle and page shell are reused as is. The forces in Context are timing (no email, no two factor yet) and processor duty, and Option 1 answers both without blocking: the copy link replaces email until #9, and the agreement record plus the policy backstop answer art. 28. Option 3 would ship sooner but makes every routine fix a production terminal session; Option 2 contradicts two earlier decisions; Option 4 costs more to run than it protects at this size.

**Sub decisions** (each with its runner up):
- **First admin through `pnpm admin:create` on the owner connection** [SQL by hand in the Neon console]: repeatable, applies the password rules and records an event; only the owner may write `system_admin`, which keeps it that way.
- **Two factor waits for #12** [block #10 on #12]: the platform role cannot read school data, so a stolen admin password can do limited harm, and #12 is required before the first real school.
- **Copy link shown once, no email queued until #9** [also queue the email now, the first answer]: changed after the cross check. A queued job would hold the raw link in plain text in the job table, and in production it could not be sent before #9 anyway. #9 designs how an emailed link travels.
- **7 days, resend replaces the link** [72 hours; 14 days]: long enough for a busy faglig leder, short enough that a forgotten link dies.
- **One flow for new and existing accounts** [always set a password]: one login across schools (F-080) means an existing account must never be overwritten by whoever holds a link; it must sign in.
- **Accept signs the person in** [send them to `/logg-inn` afterwards]: one less step, through Better Auth's own server call so the normal sign in record and cookie apply.
- **School creation asks only display name, slug and org number** [look up the legal name in Brønnøysundregistrene]: #15 owns the profile; an external call adds a failure mode for little gain now.
- **Admin pages: list, create, agreement, rename, pause, resume, close, invite, resend, withdraw** [leave out close]: closing is the clean end of a customer, guarded by typing the slug and by `school_closed_is_final`.
- **A plain 404 for non admins** [a 403 page]: does not reveal the area exists.
- **`platform_event` table now** [log lines until #13]: art. 28 (3) h asks the processor to show compliance; an append only table is that evidence, and retrofitting a log is harder than adding it.
- **Agreement date, version and signer, required before the first invite** [leave it to #35]: art. 28 needs it in place before the leader's personal data is stored; the version and signer make the date mean something.
- **Statens vegvesen approval is a warning, not a gate** [a required "approval confirmed" tick]: the operator cannot check the register, and the duty sits with the school.
- **Own `member_invite` table** [Better Auth's `verification` table]: invites belong to a member and a school, need RLS and #11's app role policies, and must not be swept by Better Auth's own token cleanup.
- **`member_invite_lookup` security definer function** [a global table without RLS]: the accept page needs exactly one row by hash before it knows the school; a function that answers only an exact hash gives that without letting anything list invites.
- **Token in the URL fragment, kept in `sessionStorage` across sign in** [a query string plus a path scoped cookie, the first draft]: changed after the cross check. A fragment never reaches the server, logs or a referrer, and a `Path=/invitasjon` cookie is not sent to server function calls.
- **No foreign keys on `platform_event`, and an append only trigger** [`ON DELETE RESTRICT` keys]: changed after the cross check. Keys would block the purge of closed schools and #44's account deletion, and grants alone do not stop the owner.
- **Withdraw keeps the invite row with a null token** [delete it]: the stored email lets a re invite of the same person reuse their member row, since the platform can neither read names nor delete members.
- **Accept leaves `email_verified` false** [set it true]: changed after the cross check. A link carried by hand proves nothing about the mailbox.
