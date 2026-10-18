# 0024. Rationale

## Context

The pre-ship review of 2026-10-18 found `redactEvent` and core `redact` (spec 0003) and `anonymise` and `listSchoolIds` (spec 0002) with no caller, and no closed school purge at all, so a mistyped name could never leave a case and leavers' data stayed forever. Both were logged in the scope's Known limits as due before the first real school. Kasper asked for them on 2026-10-18.

## Options considered

- **Redaction**: a button per line and entry (chosen); a per case "Rediger historikk" mode (more UI, nothing gained); stating the gap in the DPA (fails GDPR by design).
- **Who runs retention**: the owner connection in one task (chosen, reaches closed schools); a fan out per school through `withSchoolJob` (refuses closed schools, and anonymise has no school action); a SQL function (binds only callers who use it, as spec 0003 found).
- **When**: automatic once on (chosen, the agent's advice); a button for the faglig leder (nobody presses it once a school closes, and spec 0002's `#44` button can still come).
- **Production switch**: an env mode with `report` (chosen, a dry run that shows counts in the logs); a feature flag in the database (more moving parts for one switch).

## Rationale

Legal notes from the faglig-leder agent, 2026-10-18 (Lovdata blocked; from `docs/legal/`): tof § 5-5 (4) and § 5-6 (4) say the elevfortegnelse and opplæringskort "skal oppbevares i fem år uavhengig av om trafikkskolen ... er avviklet"; § 6-6 (2) says only "Gjennomført veiledning og kontroll skal dokumenteres skriftlig". GDPR art. 28 (3) a makes the DPA the documented instruction, and (3) g lets the controller choose deletion or return at the end, so an export should come before the first purge. A health remark is art. 9 data; the bare helseattest delivery date is weaker, and spec 0023 already deletes it on leaving. Foreldelsesloven was not checked; a lawyer could argue the number.

## References

- The pre-ship review of 2026-10-18 (kept outside the repo; its B5 and L2 were the scope's Known limits until this spec), specs [0002](../0002-data-model-tenancy/index.md), [0003](../0003-case-model/index.md), [0004](../0004-permission-model/index.md), [0014](../0014-two-factor-step-up-account/index.md), [0023](../0023-approval-period-etterutdanning/index.md).
