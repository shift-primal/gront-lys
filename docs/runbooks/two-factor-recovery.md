# Runbook: two factor recovery

Two cases need a person instead of a screen ([spec 0014](../specs/0014-two-factor-step-up-account/index.md)):

1. A faglig leder lost both phone and recovery codes. Support resets them from `/admin` (AC-12), after checking who is asking.
2. A system admin lost both. No screen resets an admin (`is_admin`), so another person with database access does it by hand (below).

A person who still has one recovery code needs neither: they sign in with "Bruk en gjenopprettingskode i stedet", then use "Sett opp på nytt" or "Lag nye koder" on `/konto/to-trinn`.

## 1. Check a faglig leder's identity by phone

Anyone can email or call claiming to be a school's leader. The reset sends a password reset to the leader's own address, so a caller still needs that mailbox. Even so, check before you press the button:

1. Do not use a number the caller gives you. Call the school's own number from its public website, or one you already had on file, and ask for the leader by name.
2. Ask them to confirm the email address they sign in with. Never read it out to them.
3. If anything is off (the school does not know the request, the name does not match, there is pressure to hurry), stop. Tell them to ask from the school's own email or phone, and write down what happened.
4. When it checks out: on `/admin/skoler/<id>`, the leader's row, **Tilbakestill to-trinns**. Confirm with your own code ("Bekreft at det er deg"). Their two factor, sessions and remembered browsers are removed, their password is removed, and the reset email goes to their own address. Tell them to look in their inbox, set a new password, and set up two factor again at the next sign in.

The reset is recorded as `platform_event` `two_factor_reset` (school and member) and `account_event` `two_factor_reset`.

## 2. Restore a system admin

This needs a second person with access to the environment's Neon project. Never reset your own account this way without a second person checking it is you.

1. **Check who is asking.** Talk to the admin in person or on a video call you started, on a channel you already know is theirs. An email or chat message is not enough.
2. **Open the SQL editor** in the Neon console, on the environment's branch (`production` or `staging`). It runs as `gront_lys_owner`, the only role that may touch `system_admin` accounts ([database roles](database-roles.md)).
3. **Find the account and check it is an admin:**

   ```sql
   select u.id, u.two_factor_enabled
   from "user" u join system_admin a on a.user_id = u.id
   where u.email = lower('admin@example.no');
   ```

   One row with `two_factor_enabled = true` is what you expect. No row means the address is wrong or the account is not an admin. Stop.
4. **Reset, in one transaction.** These are the same steps as the leader reset in `resetTwoFactor` (`packages/db/src/auth.ts`). Replace each `<id>` with the id from step 3:

   ```sql
   begin;
   delete from two_factor where user_id = '<id>';
   update "user" set two_factor_enabled = false where id = '<id>';
   delete from verification
     where value = '<id>'
       and (identifier like 'trust-device-%' or identifier like '2fa-%');
   delete from session where user_id = '<id>';
   insert into account_event (user_id, kind) values ('<id>', 'two_factor_reset');
   commit;
   ```

   The password stays, so the admin signs in with it. An admin who also lost the password runs `admin-create` for their email afterwards ([first admin runbook](first-admin-and-school.md#2-your-admin-account-and-the-live-breach-check)), which replaces it.
5. **Record why.** The database row says only that a reset happened. Write who asked, who checked them and how, who ran the SQL, and when, in the ops log you keep for production changes. Never write a code, a password or the secret there.
6. **Set it up again.** The admin signs in, lands on `/konto/to-trinn` (two factor is required for a system admin, AC-4), sets up the app, and saves the new recovery codes somewhere other than the phone.

## Check it worked

- In the SQL editor, `select two_factor_enabled from "user" where id = '<id>';` answers `false` before the admin sets it up again, then `true`.
- `select kind, at from account_event where user_id = '<id>' order by at desc limit 3;` shows `two_factor_reset`, then `two_factor_enabled` once they are done.
