import type { MemberRole, SchoolAccess } from '@gront-lys/core/tenancy'
import { m } from '@gront-lys/i18n/messages'
import { Badge, type BadgeTone } from '@gront-lys/ui/badge'
import { ListRow, ListRows } from '@gront-lys/ui/list-row'
import { PageHeader } from '@gront-lys/ui/page-header'
import { Link } from '@tanstack/react-router'
import { roleLabel } from './labels'

export type PickerSchool = {
  readonly slug: string
  readonly displayName: string
  readonly role: MemberRole
  readonly access: SchoolAccess | 'paused'
}

const accessBadge: Record<
  PickerSchool['access'],
  { tone: BadgeTone; label: () => string }
> = {
  full: { tone: 'ok', label: m.landing_access_full },
  paused: { tone: 'warning', label: m.landing_access_paused },
  read_only: { tone: 'info', label: m.landing_access_read_only },
}

// The plain words for a school's access, also used by the switcher in the account menu.
export function accessLabel(access: PickerSchool['access']): string {
  return accessBadge[access].label()
}

// /velg-skole: each school's name, the person's role there, and the paused or read only marker,
// as rows linking to the school's I dag (spec 0006, AC-16; spec 0032, AC-11).
export function SchoolPicker({
  schools,
}: {
  readonly schools: readonly PickerSchool[]
}) {
  return (
    <>
      <PageHeader
        title={m.landing_picker_title()}
        lead={m.landing_picker_lead()}
      />
      <ListRows aria-label={m.landing_picker_caption()}>
        {schools.map((school) => {
          const badge = accessBadge[school.access]
          return (
            <ListRow
              key={school.slug}
              render={
                <Link
                  to="/s/$schoolSlug/i-dag"
                  params={{ schoolSlug: school.slug }}
                />
              }
              title={school.displayName}
              meta={roleLabel(school.role)}
              trail={<Badge tone={badge.tone}>{badge.label()}</Badge>}
            />
          )
        })}
      </ListRows>
    </>
  )
}
