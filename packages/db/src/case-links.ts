import {
  type CaseLinkChange,
  type CaseLinkKind,
  type CaseStage,
  caseEventBodySchema,
  caseLinkKinds,
  caseReference,
  caseStages,
} from '@gront-lys/core/cases'
import { err, ok, type Result } from '@gront-lys/core/result'
import { sql } from 'drizzle-orm'
import { caseEvent, caseLink } from './schema/index.ts'
import type { Tx } from './tenancy.ts'

const currentSchool = sql<string>`app_school_id()`

// `outgoing` when this case is the link's `from` end (a follow up's "Laget fra"), `incoming`
// when the other case points here ("Tiltak laget herfra").
export const caseLinkDirections = ['outgoing', 'incoming'] as const
export type CaseLinkDirection = (typeof caseLinkDirections)[number]

// One link as the viewer sees it, with the other case's spine (spec 0019, AC-11).
export type CaseLinkRow = {
  readonly kind: CaseLinkKind
  readonly direction: CaseLinkDirection
  readonly caseId: string
  readonly type: string
  readonly number: number
  readonly reference: string
  readonly title: string
  readonly step: string
  readonly stage: CaseStage
  // The meeting decision a follow up was made from (spec 0020, AC-8), on a `created_from` link.
  readonly sourceEventId?: string
}

type LinkRecord = {
  source_event_id: string | null
  kind: string
  outgoing: boolean
  case_id: string
  type: string
  number: number
  title: string
  step: string
  stage: string
}

// Every link of a case the viewer can see, in one query joining `case_file` under RLS: the
// SELECT policy on `case_link` shows a link only when both ends are visible, so a link to a
// hidden case is no row, never a placeholder. Filtered by kind and direction when asked;
// ordered by the other case's type and number. Nothing here is ever counted for a page.
export async function listCaseLinks(
  tx: Tx,
  input: {
    readonly caseId: string
    readonly kind?: CaseLinkKind
    readonly direction?: CaseLinkDirection
  },
): Promise<readonly CaseLinkRow[]> {
  const id = sql`${input.caseId}::uuid`
  const kind = input.kind ? sql`and l.kind = ${input.kind}` : sql``
  const direction =
    input.direction === 'outgoing'
      ? sql`and l.from_case_id = ${id}`
      : input.direction === 'incoming'
        ? sql`and l.to_case_id = ${id}`
        : sql``
  const result = await tx.execute<LinkRecord>(sql`
    select l.kind, l.source_event_id, l.from_case_id = ${id} as outgoing, c.id as case_id, c.type, c.number,
      c.title, c.step, c.stage
    from case_link l
    join case_file c on c.school_id = l.school_id
      and c.id = case when l.from_case_id = ${id} then l.to_case_id else l.from_case_id end
    where (l.from_case_id = ${id} or l.to_case_id = ${id}) ${kind} ${direction}
    order by c.type, c.number`)
  return result.rows.flatMap((row): CaseLinkRow[] => {
    const linkKind = caseLinkKinds.find((k) => k === row.kind)
    const stage = caseStages.find((s) => s === row.stage)
    // The CHECKs keep both in their lists.
    if (!linkKind || !stage) throw new Error('a link row outside its CHECKs')
    return [
      {
        kind: linkKind,
        direction: row.outgoing ? 'outgoing' : 'incoming',
        caseId: row.case_id,
        type: row.type,
        number: row.number,
        reference: caseReference(row.type, row.number),
        title: row.title,
        step: row.step,
        stage,
        ...(row.source_event_id ? { sourceEventId: row.source_event_id } : {}),
      },
    ]
  })
}

// Inside `withSchool`, after every check passed: the link row and `link_added` on both cases,
// which never bump either case's version (spec 0019, AC-9). The insert policy needs both ends
// visible, so a hidden or guessed end is `not_found`, never a foreign key error. On create only
// the source is locked, since the new case is born in this transaction; a `related` link
// (#27) locks both cases in id order under RLS before it gets here.
export async function writeCaseLink(
  tx: Tx,
  link: CaseLinkChange,
): Promise<Result<void, 'not_found'>> {
  const ends = [link.fromCaseId, link.toCaseId]
  if (link.events.some((e) => !ends.includes(e.caseId))) {
    throw new Error('a link event on a case outside the link')
  }
  try {
    await tx.transaction(async (sp) => {
      await sp.insert(caseLink).values({
        schoolId: currentSchool,
        fromCaseId: link.fromCaseId,
        toCaseId: link.toCaseId,
        kind: link.kind,
        sourceEventId: link.sourceEventId,
      })
    })
  } catch (error) {
    if (hiddenEnd(error)) return err('not_found')
    throw error
  }
  await tx.insert(caseEvent).values(
    link.events.map(({ actor, kind, body, caseId, ...event }) => {
      caseEventBodySchema.parse({ kind, body })
      return {
        ...event,
        kind,
        body,
        caseId,
        schoolId: currentSchool,
        actorKind: actor.kind,
        actorMemberId: actor.kind === 'member' ? actor.memberId : undefined,
      }
    }),
  )
  return ok()
}

// A row the insert policy refused (42501), or an end that is no case at all (23503).
function hiddenEnd(error: unknown): boolean {
  for (let e = error; e; e = (e as { cause?: unknown }).cause) {
    if (typeof e !== 'object') return false
    const code = (e as { code?: unknown }).code
    if (code === '42501' || code === '23503') return true
  }
  return false
}
