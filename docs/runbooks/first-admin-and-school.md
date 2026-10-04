# Runbook: first admin and first school in production

Production starts with no accounts: `db:seed` refuses it, and `auth:set-password` only changes an account that already exists. This runbook gets your own system admin account into production, runs the two live checks spec 0006 still owes, and then onboards the first school ([spec 0008](../specs/0008-school-provisioning/index.md)). Do it once, after a deploy that carries migration `0016_school_provisioning` (the deploy workflow migrates before it redeploys).

## 1. The owner connection string

`pnpm admin:create --env prod` reads `PROD_DATABASE_URL_UNPOOLED` (the owner connection, the only role that writes `system_admin`) from Secrets Manager by key. Check that it is there, printing only the key names:

```bash
export BWS_ACCESS_TOKEN="$(secret-tool lookup service bws account gront-lys)"
project_id="$(bws project list -o json | jq -r '.[] | select(.name == "gront-lys") | .id')"
bws secret list "$project_id" -o json | jq -r '.[].key' | grep -x PROD_DATABASE_URL_UNPOOLED
```

No line back means it is missing. Build the owner string for the `prod` branch ([database roles runbook](database-roles.md#3-build-the-connection-strings), the direct host, not the pooler), then add it as `PROD_DATABASE_URL_UNPOOLED` ([Add a secret](secrets-manager.md#add-a-secret), steps 1 and 2 only: the script finds it by key, so `.env.schema` needs no change).

## 2. Your admin account, and the live breach check

Run this from your own machine (it needs `bws`, `secret-tool` and `jq`):

```bash
pnpm admin:create you@example.no --env prod
```

It asks for a typed `y` before it touches production, then your name (only when the account is new), then a password without echo.

1. **First run, the owed breach check** (spec 0006, AC-8): type `password1234` as the password. Expect `That password is in the Have I Been Pwned breach list. Nothing changed.` This calls the same `checkBreached` as the server, against the live Pwned Passwords API. Tick the breach part of the reset step in [spec 0006's verify.md](../specs/0006-sign-in-sessions/verify.md).
2. **Second run, for real:** a long, unique password (12 to 128 characters) you keep in your password manager. Until two factor ships (#12), this password alone guards the admin area. Expect `Account created and made a system admin.` For an account that already exists, it first says `Passordet til denne kontoen blir erstattet` and asks for `y`.
3. Running it a third time answers `That account is already a system admin. Nothing changed.`

You may want to check that the web container reaches the API too, since the server accepts a password with only a Sentry warning when the check times out. In Coolify, open a terminal on `gront-lys-web` and run:

```bash
node -e "fetch('https://api.pwnedpasswords.com/range/5BAA6').then(r => console.log(r.status))"
```

`200` means the server's own breach check works.

## 3. Sign in, and the live `x-forwarded-for` check

1. Open `https://grontlys.haugestol.com/logg-inn` and sign in. With no school, you land on `/admin` (spec 0008, AC-16), and the account menu shows "Administrasjon".
2. Run the Traefik check from [rebuild server, step 6](rebuild-server.md#6-deploy-and-check) with your new account: sign in through `curl` with `x-forwarded-for: 203.0.113.77`, then in the Neon SQL editor on `prod`:

   ```sql
   select ip_address from session order by created_at desc limit 1;
   ```

   Expect your own public address, never `203.0.113.77` and never empty. Tick that step in [spec 0006's verify.md](../specs/0006-sign-in-sessions/verify.md).

## 4. The first school

Wait for two factor (#12) before you invite a real school (spec 0008, Consequences). Until then the admin area sits behind a password only.

1. `/admin`, then **Ny skole**: the name, the address (slug, fixed for good), the org number, and the data processing agreement once it is signed. A leader cannot be invited before the agreement is recorded.
2. On the school's page, invite the faglig leder with their name and email. Check first that Statens vegvesen has approved them as faglig leder (trafikklærerforskriften § 5); the form only reminds you.
3. Copy the link at once: it shows only this one time and works for 7 days. Send it by a channel you trust (not email until #9). Anyone who reads it can set the password. Lost it? **Send ny lenke** makes a new one and kills the old.
4. When they accept, the school's leader shows as "Aktiv" in `/admin`.

## If something goes wrong

- **Wrong person invited:** **Trekk tilbake** on the school's page, then invite again.
- **Paused or closed by mistake:** **Gjenoppta** brings a paused school back. Closing is final, by design; a closed school stays read only for its faglig leder.
- **Remove an admin:** SQL by hand on the owner connection (`delete from system_admin where user_id = …`). No screen exists yet.
