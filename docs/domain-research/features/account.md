# Features: Account

Signing in and keeping an account safe. The accounts hold sensitive staff data, so security is part of the product, not an add on.

### F-075 Sign in · first release
**Job:** get in securely.
**What Grønt Lys does:** email and password, a visible "forgot password" link, and a clear message when an account is locked.
**Rules:** failed sign ins, lockouts and password resets are logged in the audit log (F-067).

### F-076 Change password and email · first release
**Job:** keep your own credentials current.
**What Grønt Lys does:** change the password with the current one, new and repeat. Change the email with the current password; the new address must be confirmed before it takes effect.

### F-077 Two factor sign in · first release
**Job:** protect an account that holds sensitive staff data.
**What Grønt Lys does:** a six digit code from an authenticator app, with recovery codes. Required for the faglig leder and deputy leads, who can read deviations, private notes and sick leave dates; other roles are nudged to turn it on. The faglig leder can reset another person's two factor (F-068, F-073).

### F-078 Active sessions · first release
**Job:** spot and end sign ins you don't recognise.
**What Grønt Lys does:** each session with start, last active, IP address and browser, the current one marked, and a sign out per session. Linked from the account menu.

### F-079 Step up confirmation for sensitive actions · first release
**Job:** make sure the right person is at the keyboard before privileged changes.
**What Grønt Lys does:** asks for the password again, or the second factor when it is on, before role and status changes and personal data deletion.
**Rules:** every step up is logged in the audit log.

### F-080 One account across several schools · first release
**Job:** let a person who works at two schools use one login.
**What Grønt Lys does:** adding someone whose email already has an account links them to the new school. They sign in with their existing password and switch between schools in the header (F-002).
**Rules:** data is kept fully apart per school. See [spec 0002](../../specs/0002-data-model-tenancy/index.md).
