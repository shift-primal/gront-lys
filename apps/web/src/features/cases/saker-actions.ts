import {
  caseListPageSize,
  caseUrgencyKey,
  type SakerCursor,
  type SakerFilters,
  type SakerKind,
  type SakerRow,
  sakerCursorFor,
  sakerKindsFor,
  sakerKindTypes,
  sakerRow,
  sakerSectionKeys,
  sakerStages,
} from '@gront-lys/core/cases'
import { osloDay } from '@gront-lys/core/oslo'
import { type ClassOption, licenceClasses, listCases } from '@gront-lys/db'
import type { SchoolHandlerContext } from '#/features/access/school-fn'

export type SakerData = SakerFilters & {
  readonly slug: string
  readonly after?: SakerCursor | undefined
}

export type SakerList = {
  readonly rows: readonly SakerRow[]
  // The cursor for "Vis flere"; none on the last page.
  readonly nextAfter: SakerCursor | undefined
  // The filters as applied: a kind the role has no chip for, or a class code that is no licence
  // class, reads as every one.
  readonly filters: SakerFilters
  readonly kinds: readonly SakerKind[]
  readonly classes: readonly ClassOption[]
  // When the list was read, so the browser counts days the way the server did.
  readonly now: Date
}

// Saker (spec 0032, AC-14): every case the member may see, of every kind, most urgent first. RLS
// decides every row, as it did for the five old lists, so a member sees here exactly what those
// showed them; the filters only narrow. 50 rows a page, "Vis flere" on the last row's key.
export async function listSakerAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<SakerData>) {
  const now = new Date()
  const today = osloDay(now)
  const kinds = actor.kind === 'member' ? sakerKindsFor(actor.role) : []
  const classes = await licenceClasses(tx)
  const filters: SakerFilters = {
    ...(data.type && kinds.includes(data.type) ? { type: data.type } : {}),
    status: data.status,
    owner: data.owner,
    ...(data.class === '_none' || classes.some((c) => c.code === data.class)
      ? { class: data.class }
      : {}),
  }
  const after = sakerCursorFor(data.after, filters)
  const page = await listCases(tx, {
    type: filters.type ? sakerKindTypes[filters.type] : undefined,
    filters: {
      status: 'all',
      stages: sakerStages(filters.status),
      severity: [],
      classCode: filters.class,
      ownerMemberId:
        filters.owner === 'me' && actor.kind === 'member'
          ? actor.memberId
          : undefined,
    },
    after: undefined,
    limit: caseListPageSize,
    sectionKeys: sakerSectionKeys,
    urgency: {
      today,
      after: after ? { key: after.key, id: after.id } : undefined,
    },
  })
  const last = page.cases.at(-1)
  const value: SakerList = {
    rows: page.cases.map((listed) =>
      sakerRow(
        actor,
        listed,
        listed.closedAt ? osloDay(listed.closedAt) : undefined,
      ),
    ),
    nextAfter:
      page.next !== undefined && last
        ? { key: caseUrgencyKey(last, today), id: last.id, filters }
        : undefined,
    filters,
    kinds,
    classes,
    now,
  }
  return { ok: true as const, value }
}
