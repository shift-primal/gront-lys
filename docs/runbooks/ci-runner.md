# Runbook: the self hosted CI runner

The `check` and `e2e` jobs in `.github/workflows/check.yml` run on a self hosted runner when it is online, and on GitHub's `ubuntu-latest` otherwise. Most of their time is spent waiting on the Neon test branch in Frankfurt: from GitHub's runners in the US a run took about 15 minutes of Vitest, from a machine in Europe about 3.

The runner today is the developer PC `kash-desktop`, label `kasper-pc`.

## How the choice is made

The `changes` job asks GitHub's API whether a runner with the label `kasper-pc` is online, using the secret `RUNNER_STATUS_TOKEN`, and passes the answer to `check` and `e2e` as `runs-on`. GitHub never falls back on its own (a job for an offline self hosted runner waits in the queue for up to a day), which is why the workflow asks first. If the token is missing or the API call fails, both jobs run on GitHub.

On the self hosted runner, `e2e` starts the app on ports 3200 and 3300 (`E2E_PORT`, `E2E_PROD_PORT`), so your own `pnpm dev` on 3000 can keep running. It skips the Playwright browser cache and the `--with-deps` install, since the runner user cannot install system packages.

## Set up a runner

1. Make a user just for the runner, with no `sudo`, not in `docker` or `wheel`, and unable to read your home folder:

   ```bash
   sudo useradd -m ghrunner
   ```

2. On GitHub: Settings, Actions, Runners, New self hosted runner, Linux x64. Copy the token it shows (single use, valid for an hour).
3. Download and register as that user. Take the version and checksum from the GitHub page:

   ```bash
   sudo -iu ghrunner bash -c '
     mkdir -p ~/actions-runner && cd ~/actions-runner &&
     curl -sLo runner.tar.gz https://github.com/actions/runner/releases/download/v<version>/actions-runner-linux-x64-<version>.tar.gz &&
     echo "<checksum>  runner.tar.gz" | sha256sum -c &&
     tar xzf runner.tar.gz &&
     ./config.sh --unattended --replace --url https://github.com/shift-primal/gront-lys-app \
       --token <token> --name kash-desktop --labels kasper-pc
   '
   ```

4. Install it as a service that starts on boot and runs as `ghrunner`:

   ```bash
   sudo bash -c 'cd /home/ghrunner/actions-runner && ./svc.sh install ghrunner && ./svc.sh start && ./svc.sh status'
   ```

5. Playwright's Chromium needs the system libraries `pnpm e2e` already needs on that machine. On Ubuntu or Debian, `sudo npx playwright install-deps chromium` installs them; on Arch, a working local `pnpm e2e` means they are there.

GitHub then lists the runner as Idle with the label `kasper-pc`.

## The status token

A fine grained personal access token: resource owner `shift-primal`, only the `gront-lys-app` repository, Repository permission Administration set to read only (Metadata read only comes with it). Its home is the Secrets Manager key `RUNNER_STATUS_TOKEN` ([the Secrets Manager runbook](secrets-manager.md)); `pnpm secrets:github` pushes it to the repo. It expires after a year: make a new one, replace the value in Secrets Manager, and run `pnpm secrets:github` again. Until then, CI quietly runs everything on GitHub.

## Day to day

- Before you shut down or suspend, a job that has already been sent to the runner waits until it is back. Stop the service first if a run is about to start: `sudo systemctl stop actions.runner.shift-primal-gront-lys-app.kash-desktop.service` (start brings it back).
- The runner keeps the pnpm store, Playwright's browser and old checkouts under `/home/ghrunner`. If the disk fills, clear `/home/ghrunner/actions-runner/_work`.
- To retire a machine: `sudo bash -c 'cd /home/ghrunner/actions-runner && ./svc.sh stop && ./svc.sh uninstall'`, then remove the runner on GitHub (Settings, Actions, Runners) and `sudo userdel -r ghrunner`.

## Risks

Each run executes `pnpm install`, so a malicious npm package runs on the runner's machine instead of a throwaway VM. The separate `ghrunner` user is what keeps it away from your SSH keys, the Bitwarden token in your keyring, and your browser. Never add `ghrunner` to `docker`, `wheel` or your own group. The repo is private, so only people with write access can run code there; never use a self hosted runner on a public repo.
