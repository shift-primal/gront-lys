import type { AccessActor } from '@gront-lys/core/access'
import { caseReference, newCaseNotice } from '@gront-lys/core/cases'
import { and, eq } from 'drizzle-orm'
import { queueEmail } from './jobs.ts'
import { caseFile, member, school, user } from './schema/index.ts'
import type { Tx } from './tenancy.ts'

export type NewCaseNoticeInput = {
  readonly schoolId: string
  readonly caseId: string
  readonly type: 'deviation' | 'tea_deviation'
  readonly number: number
  readonly replayed: boolean
  readonly reporter: AccessActor
  // The email's delivery id, or none when this deployment sends no email (AC-2).
  readonly deliveryId: string | undefined
}

// The faglig leder's email about a case someone else just reported (spec 0037), inside the
// reporter's `withSchool` transaction right after `createCaseRecord`, so a rolled back case sends
// nothing (AC-3). Core decides whether to send (`newCaseNotice`); the leader's address is read
// here and goes only into the job, never back to the reporter. True when an email was queued.
export async function queueNewCaseNotice(
  tx: Tx,
  input: NewCaseNoticeInput,
): Promise<boolean> {
  if (input.deliveryId === undefined || input.replayed) return false
  const [leader] = await tx
    .select({ memberId: member.id, userId: user.id, email: user.email })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(and(eq(member.role, 'faglig_leder'), eq(member.status, 'active')))
  // The reporter is on the case they made, so they read its due date.
  const [made] = await tx
    .select({ dueOn: caseFile.dueOn })
    .from(caseFile)
    .where(eq(caseFile.id, input.caseId))
  if (!made) throw new Error('a new case notice for a case that is not there')
  const notice = newCaseNotice({
    type: input.type,
    reporter: input.reporter,
    leaderMemberId: leader?.memberId,
    replayed: input.replayed,
    dueOn: made.dueOn ?? undefined,
  })
  if (!notice || !leader) return false
  const [here] = await tx
    .select({ name: school.displayName, slug: school.slug })
    .from(school)
    .where(eq(school.id, input.schoolId))
  if (!here) throw new Error('a new case notice outside its school')
  await queueEmail(tx, {
    deliveryId: input.deliveryId,
    to: leader.email,
    template: 'new_case',
    fields: {
      schoolName: here.name,
      slug: here.slug,
      caseType: input.type,
      reference: caseReference(input.type, input.number),
      ...(notice.dueOn !== undefined ? { dueOn: notice.dueOn } : {}),
    },
    userId: leader.userId,
    schoolId: input.schoolId,
  })
  return true
}
