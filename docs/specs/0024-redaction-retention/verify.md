# 0024. Verify plan

- AC-1, AC-3: `apps/web/tests/features/cases/redact-action.int.test.ts` (the leader only, `not_found`, `already_redacted`, the null body, who and why on the page); the step up guard in `tests/features/access/server-fn-guard.test.ts`.
- AC-2, AC-3: `apps/web/e2e/redaction.spec.ts` (the button, the dialog with axe, step up, "Innhold fjernet" with "Fjernet av" and "Grunn", the reporter never offered it).
- AC-4: `packages/core/tests/access/view.test.ts` and `cases/minutes-receipts.test.ts`; `redactable` in `cases/case.test.ts`.
- AC-5, AC-8: `apps/worker/tests/tasks/retention.test.ts` (each mode, one log line, check ins, an error) and `tests/index.test.ts` (the cron line).
- AC-6, AC-7: `packages/db/tests/retention.int.test.ts` (a leaver due and one not, in an open and a closed school, report writing nothing; the demo school closed in 2020 purged across every table, one closed today kept; `purgeOrder` against the catalog).
- Live, after merge: staging's worker logs `retention done` the first night; production logs `retention report, nothing written` with zero counts.
