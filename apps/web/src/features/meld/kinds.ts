import {
  deviation,
  followUp,
  hospitering,
  meeting,
  teaDeviation,
} from '@gront-lys/core/cases'
import type { MemberRole } from '@gront-lys/core/tenancy'
import { m } from '@gront-lys/i18n/messages'
import type { CaseKind } from '@gront-lys/ui/kind-badge'

// The kinds Meld offers (spec 0032, AC-19), in order, each with its form's address and the roles
// that may create it: the same `creators` the server checks on save.
export const meldKinds = [
  {
    path: '/s/$schoolSlug/meld/avvik',
    kind: 'avv',
    code: 'AVV',
    creators: deviation.creators,
    title: m.meld_avvik,
    meta: m.meld_avvik_meta,
  },
  {
    path: '/s/$schoolSlug/meld/tea',
    kind: 'tea',
    code: 'TEA',
    creators: teaDeviation.creators,
    title: m.meld_tea,
    meta: m.meld_tea_meta,
  },
  {
    path: '/s/$schoolSlug/meld/tiltak',
    kind: 'til',
    code: 'TIL',
    creators: followUp.creators,
    title: m.meld_tiltak,
    meta: m.meld_tiltak_meta,
  },
  {
    path: '/s/$schoolSlug/meld/hospitering',
    kind: 'hos',
    code: 'HOS',
    creators: hospitering.creators,
    title: m.meld_hospitering,
    meta: m.meld_hospitering_meta,
  },
  {
    path: '/s/$schoolSlug/meld/mote',
    kind: 'mot',
    code: 'MØT',
    creators: meeting.creators,
    title: m.meld_mote,
    meta: m.meld_mote_meta,
  },
] as const satisfies readonly {
  readonly path: string
  readonly kind: CaseKind
  readonly code: string
  readonly creators: readonly MemberRole[]
  readonly title: () => string
  readonly meta: () => string
}[]

export function meldKindsFor(role: MemberRole) {
  return meldKinds.filter((k) =>
    (k.creators as readonly MemberRole[]).includes(role),
  )
}
