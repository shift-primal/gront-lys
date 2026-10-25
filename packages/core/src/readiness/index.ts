// The compliance readiness board (spec 0022), exported as `@gront-lys/core/readiness`.

export {
  type ApprovalsMatrix,
  approvalsMatrix,
  type MatrixCell,
  type MatrixColumn,
  type MatrixNoRight,
  type MatrixRow,
} from './matrix.ts'
export {
  type CardSection,
  type ClassCover,
  type ClassGapKind,
  type ClassReadiness,
  coveringClasses,
  coverLapseWithinDays,
  type PersonGapKind,
  type PersonReadiness,
  type Readiness,
  type ReadinessAuthorisation,
  type ReadinessCounts,
  type ReadinessFacts,
  type ReadinessFix,
  type ReadinessGap,
  type ReadinessMember,
  type ReadinessRule,
  type ReadinessTone,
  readiness,
  readinessCounts,
  type SchoolGapKind,
  type SchoolReadiness,
} from './readiness.ts'
export {
  type OwnApprovalRow,
  ownApprovalRows,
  type ReadinessDatedGap,
  type ReadinessRedRow,
  todayGaps,
} from './today.ts'
