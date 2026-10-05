# Runbook: Bitwarden Secrets Manager

Every secret Grønt Lys needs outside Coolify and GitHub lives in Bitwarden Secrets Manager. Varlock reads it for local runs, and the `db:rotate`, `secrets:github` and `secrets:coolify` scripts read and write it with the `bws` CLI. Nothing needs a master password or a `bw` session.

## Layout

One project, `gront-lys`, read and written by one machine account, also `gront-lys`. Keys carry the environment as a prefix: `DEV_`, `TEST_` or `PROD_` before the env var name each becomes.

| Keys | Used for |
|---|---|
| `DEV_DATABASE_URL`, `DEV_DATABASE_URL_PLATFORM`, `DEV_DATABASE_URL_UNPOOLED`, `DEV_BETTER_AUTH_SECRET` | local runs (`DATABASE_URL*`, `BETTER_AUTH_SECRET`) |
| `TEST_DATABASE_URL`, `TEST_DATABASE_URL_PLATFORM`, `TEST_DATABASE_URL_UNPOOLED` | integration tests, locally and in CI |
| `PROD_DATABASE_URL`, `PROD_DATABASE_URL_PLATFORM`, `PROD_DATABASE_URL_UNPOOLED`, `PROD_APP_ENV`, `PROD_APP_URL`, `PROD_LOG_LEVEL`, `PROD_SENTRY_DSN`, `PROD_BETTER_AUTH_SECRET`, `PROD_BETTER_AUTH_URL`, `PROD_EMAIL_TRANSPORT` | Coolify (without the prefix), and GitHub's deploy secrets |
| `PROD_EMAIL_FROM`, `PROD_MAILJET_API_KEY`, `PROD_MAILJET_API_SECRET`, `PROD_MAILJET_WEBHOOK_SECRET` | Coolify, synced only once `PROD_EMAIL_TRANSPORT` is `mailjet` ([Mailjet runbook](email-mailjet.md)) |
| `COOLIFY_TOKEN`, `COOLIFY_WEBHOOK_WEB`, `COOLIFY_WEBHOOK_WORKER` | the deploy workflow |
| `COOLIFY_CLI_TOKEN` | the `coolify` CLI ([rebuild runbook](rebuild-server.md)) |
| `RUNNER_STATUS_TOKEN` | the check workflow, to see whether the self hosted runner is online ([CI runner runbook](ci-runner.md)) |

The token on your machine can read prod too. If that stops being fine, move the `PROD_` and Coolify keys into a project of their own with its own machine account.

`.env.schema` and `scripts/github-secrets/.env.schema` point at secrets by id, since the plugin reads nothing else. The scripts find secrets by key.

## Set up a machine

1. Install `bws`: `curl https://bws.bitwarden.com/install | sh`, then check `bws --version`.
2. Store the machine account's access token in the login keyring (it prompts for it):

   ```bash
   secret-tool store --label='bws gront-lys' service bws account gront-lys
   ```

`.env.schema` and the scripts read it back with `secret-tool lookup service bws account gront-lys`. A new access token is shown once, when you create it (Secrets Manager, Machine accounts, the account, Access tokens); name it after the machine it lives on. To replace one, run the store command again.

## Add a secret

1. Create it in `gront-lys`, keyed by its env var name with the environment prefix.
2. Copy its id (the secret's menu, Copy secret UUID).
3. Point `.env.schema` (or `scripts/github-secrets/.env.schema`) at it with `bitwarden("<id>")`, with the key in a comment above it.
