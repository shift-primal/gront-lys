// Whether a school has its data processing agreement on record (GDPR art. 28, spec 0008).
// The database holds all three columns or none (school_dpa_complete).
export function dpaComplete(school: {
  readonly dpaSignedOn: string | undefined
  readonly dpaVersion: string | undefined
  readonly dpaSignedBy: string | undefined
}): boolean {
  return (
    school.dpaSignedOn !== undefined &&
    school.dpaVersion !== undefined &&
    school.dpaSignedBy !== undefined
  )
}
